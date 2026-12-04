import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { parsePastedSubtasks, serializeSubtasks, readSubtasks } from '../lib/utils/subtasks.ts'

test('private links isolate projects and reject unauthorized reads and writes', async () => {
    const db = new PGlite()
    const admin = '00000000-0000-0000-0000-000000000001'
    const member = '00000000-0000-0000-0000-000000000002'
    const project = '00000000-0000-0000-0000-000000000003'
    const other = '00000000-0000-0000-0000-000000000004'
    const workspace = '00000000-0000-0000-0000-000000000005'
    const token = 'a'.repeat(64)
    const replacement = 'b'.repeat(64)
    const rpc = async (value = token) => (await db.query('SELECT public.get_shared_project($1) AS project', [value])).rows[0].project
    async function asRole(role, user = '') {
        await db.exec(`RESET ROLE; SET ROLE ${role}`)
        await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [user])
    }
    try {
        await db.exec(`
            CREATE ROLE anon; CREATE ROLE authenticated;
            CREATE SCHEMA auth;
            CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS
                $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
            GRANT USAGE ON SCHEMA public, auth TO anon, authenticated;
            CREATE TABLE auth.users (id uuid PRIMARY KEY);
            CREATE FUNCTION public.uuid_generate_v4() RETURNS uuid LANGUAGE sql AS $$ SELECT gen_random_uuid() $$;
            CREATE TABLE public.profiles (id uuid PRIMARY KEY, full_name text, active_timer_id uuid);
            CREATE TABLE public.projects (id uuid PRIMARY KEY, workspace_id uuid, name text, color text);
            CREATE TABLE public.workspace_members (workspace_id uuid, user_id uuid, role text);
            CREATE TABLE public.project_clients (project_id uuid, user_id uuid);
            CREATE TABLE public.tasks (id uuid DEFAULT gen_random_uuid(), project_id uuid, title text,
                description text, status text, due_date timestamptz, created_at timestamptz DEFAULT now());
            CREATE TABLE public.time_entries (task_id uuid, start_time timestamptz, end_time timestamptz);
            GRANT SELECT ON public.projects, public.workspace_members, public.project_clients TO authenticated, anon;
            ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
            CREATE POLICY fixture_member_projects ON public.projects FOR SELECT TO authenticated USING (true);
            INSERT INTO auth.users VALUES ('${admin}'), ('${member}');
            INSERT INTO public.profiles VALUES ('${admin}', 'Equipo');
            INSERT INTO public.projects VALUES ('${project}', '${workspace}', 'Proyecto cliente', '#fff'),
                ('${other}', '${workspace}', 'Proyecto privado', '#000');
            INSERT INTO public.workspace_members VALUES ('${workspace}', '${admin}', 'admin'), ('${workspace}', '${member}', 'member');
            INSERT INTO public.tasks(project_id, title, description, status) VALUES
                ('${project}', 'Tarea visible', 'Nota interna secreta', 'todo'),
                ('${other}', 'Tarea de otro cliente', 'Secreto', 'done');
        `)
        const messagesMigration = await readFile(new URL('../migrations/create_project_messages.sql', import.meta.url), 'utf8')
        await db.exec(messagesMigration.replace('ALTER PUBLICATION supabase_realtime ADD TABLE project_messages;', ''))
        await db.exec('GRANT SELECT, INSERT, UPDATE ON public.project_messages TO anon, authenticated')
        await db.exec(await readFile(new URL('../migrations/20261201_project_share_links.sql', import.meta.url), 'utf8'))
        await db.exec(await readFile(new URL('../migrations/20261201_select_shared_tasks.sql', import.meta.url), 'utf8'))
        await db.exec(await readFile(new URL('../migrations/20261201_shared_subtasks.sql', import.meta.url), 'utf8'))
        await db.exec(await readFile(new URL('../migrations/20261204_subtask_timers.sql', import.meta.url), 'utf8'))
        // Extraction agrees with the editor for old checklists and imported details.
        const fixture = await readFile(new URL('./fixtures/subtareas-seo-ca.txt', import.meta.url), 'utf8')
        const subtasks = parsePastedSubtasks(fixture).map((item, index) => ({ ...item, id: `test-${index}`, isCompleted: index === 0 }))
        subtasks[0].description += '\nMés informació.\n\n- [ ] Forma part dels detalls.'
        const description = serializeSubtasks('Nota interna secreta', subtasks)
        for (const value of [null, '', 'Nota interna secreta', description, description.replace(/\n/g, '\r\n'), 'Notes\n\n---SUBTASKS---\n- [X] Fet\n- [ ] Pendent']) {
            const actual = (await db.query('SELECT public.shared_task_subtasks($1) AS subtasks', [value])).rows[0].subtasks
            assert.deepEqual(actual, readSubtasks(value || '').subtasks.map(({ id, ...item }) => item))
        }
        const visibleId = (await db.query('SELECT id FROM public.tasks WHERE project_id = $1', [project])).rows[0].id
        const otherId = (await db.query('SELECT id FROM public.tasks WHERE project_id = $1', [other])).rows[0].id
        await db.query('UPDATE public.tasks SET description = $1 WHERE id = $2', [description, visibleId])
        await db.query('INSERT INTO public.tasks(project_id, title, status, description) VALUES ($1, $2, $3, $4)', [project, 'Tarea interna oculta', 'todo', 'Privado\n\n---SUBTASKS---\n- [ ] Subtarea secreta'])

        await asRole('authenticated', admin)
        await db.query('INSERT INTO public.project_share_links(project_id, token) VALUES ($1, $2)', [project, token])
        assert.equal((await rpc()).tasks.length, 0, 'new links share no tasks by default')
        await db.query('UPDATE public.project_share_links SET visible_task_ids = $1::uuid[] WHERE project_id = $2', [[visibleId, otherId], project])
        await db.query('INSERT INTO public.project_messages(project_id, user_id, message) VALUES ($1, $2, $3)', [project, admin, 'Hola desde el equipo'])

        await asRole('authenticated', member)
        assert.equal((await db.query('SELECT * FROM public.project_share_links')).rows.length, 0)
        await assert.rejects(db.query('INSERT INTO public.project_share_links(project_id) VALUES ($1)', [other]), /row-level security/)
        assert.equal((await db.query('UPDATE public.project_share_links SET token = $1 RETURNING *', [replacement])).rows.length, 0)
        assert.equal((await db.query("UPDATE public.project_share_links SET visible_task_ids = '{}'::uuid[] RETURNING *")).rows.length, 0)
        assert.equal((await db.query('DELETE FROM public.project_share_links RETURNING *')).rows.length, 0)
        await assert.rejects(db.query('INSERT INTO public.project_messages(project_id, user_id, message) VALUES ($1, $2, $3)', [project, admin, 'Suplantación']), /row-level security/)

        await asRole('anon')
        await assert.rejects(db.query('SELECT * FROM public.project_share_links'), /permission denied/)
        await assert.rejects(db.query('SELECT * FROM public.tasks'), /permission denied/)
        await assert.rejects(rpc('invalid'), /Enlace desactivado/)
        const shared = await rpc()
        assert.equal(shared.name, 'Proyecto cliente')
        assert.equal(shared.tasks.length, 1)
        assert.equal(shared.tasks[0].title, 'Tarea visible')
        assert.equal('description' in shared.tasks[0], false)
        assert.deepEqual(shared.tasks[0].subtasks, subtasks.map(({ id, ...item }) => item))
        assert.equal(shared.tasks[0].subtasks.length, 15)
        assert.equal(JSON.stringify(shared).includes('Nota interna secreta'), false)
        assert.equal(JSON.stringify(shared).includes('Subtarea secreta'), false)
        await assert.rejects(db.query('SELECT public.shared_task_subtasks($1)', [description]), /permission denied/)
        assert.equal(shared.messages[0].author, 'Equipo')
        assert.equal('user_id' in shared.messages[0], false)
        assert.equal((await db.query('SELECT * FROM public.project_messages')).rows.length, 0)
        await assert.rejects(db.query('INSERT INTO public.project_messages(project_id, guest_name, message) VALUES ($1, $2, $3)', [project, 'Cliente', 'Sin token']), /row-level security/)
        for (const [name, message] of [['', 'hola'], ['x'.repeat(81), 'hola'], ['Cliente', ' '], ['Cliente', 'x'.repeat(4001)]]) {
            await assert.rejects(db.query('SELECT public.send_shared_project_message($1, $2, $3)', [token, name, message]), /válidos/)
        }
        await assert.rejects(db.query('SELECT public.send_shared_project_message($1, $2, $3)', ['invalid', 'Cliente', 'hola']), /Enlace desactivado/)
        await db.query('SELECT public.send_shared_project_message($1, $2, $3)', [token, ' Cliente ', ' Hola equipo '])
        const sent = (await rpc()).messages.find(m => m.is_guest)
        assert.equal(sent.author, 'Cliente')
        assert.equal(sent.message, 'Hola equipo')
        await assert.rejects(db.query('SELECT public.send_shared_project_message($1, $2, $3)', [token, 'Cliente', 'Demasiado rápido']), /Espera un momento/)

        await asRole('authenticated', admin)
        assert.ok((await db.query('SELECT * FROM public.project_messages')).rows.some(m => m.guest_name === 'Cliente'))
        await db.query("UPDATE public.project_share_links SET visible_task_ids = '{}'::uuid[] WHERE project_id = $1", [project])
        await asRole('anon')
        assert.equal((await rpc()).tasks.length, 0, 'deselecting tasks removes them from the public response')
        assert.equal((await rpc()).messages.length, 2, 'chat is preserved without visible tasks')
        await asRole('authenticated', admin)
        await db.query('UPDATE public.project_share_links SET visible_task_ids = $1::uuid[] WHERE project_id = $2', [[visibleId], project])
        await db.query('UPDATE public.project_share_links SET token = $1 WHERE project_id = $2', [replacement, project])
        await asRole('anon')
        await assert.rejects(rpc(), /Enlace desactivado/)
        await assert.rejects(db.query('SELECT public.send_shared_project_message($1, $2, $3)', [token, 'Cliente', 'Enlace antiguo']), /Enlace desactivado/)
        assert.equal((await rpc(replacement)).messages.length, 2)
        assert.equal((await rpc(replacement)).tasks[0].id, visibleId, 'rotation preserves the task selection')

        await asRole('authenticated', admin)
        await db.query('DELETE FROM public.project_share_links WHERE project_id = $1', [project])
        await asRole('anon')
        await assert.rejects(rpc(replacement), /Enlace desactivado/)
        await assert.rejects(db.query('SELECT public.send_shared_project_message($1, $2, $3)', [replacement, 'Cliente', 'Desactivado']), /Enlace desactivado/)
    } finally { await db.close() }
})
