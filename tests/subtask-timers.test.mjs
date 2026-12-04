import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { readSubtasks, serializeSubtasks } from '../lib/utils/subtasks.ts'

test('switching timers saves each session once under its parent task', async () => {
    const db = new PGlite()
    const user = '00000000-0000-0000-0000-000000000001'
    const task = '00000000-0000-0000-0000-000000000002'
    const other = '00000000-0000-0000-0000-000000000003'
    const legacy = 'Notes\n\n---SUBTASKS---\n- [ ] Primer\n- [ ] Segon'
    const migration = async name => db.exec(await readFile(new URL(`../migrations/${name}.sql`, import.meta.url), 'utf8'))
    const query = async (sql, params = []) => (await db.query(sql, params)).rows
    const start = async (taskId, subtaskId) => {
        const [result] = subtaskId
            ? await query('SELECT public.start_timer($1, NULL, $2) AS id', [taskId, subtaskId])
            : await query('SELECT public.start_timer($1, NULL) AS id', [taskId])
        return result.id
    }

    try {
        await db.exec(`
            CREATE ROLE anon;
            CREATE ROLE authenticated;
            CREATE SCHEMA auth;
            CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS
                $$ SELECT current_setting('test.user_id', true)::uuid $$;
            GRANT USAGE ON SCHEMA public, auth TO authenticated;
            CREATE TYPE task_priority AS ENUM ('medium');
            CREATE TYPE task_status AS ENUM ('todo');
            CREATE TABLE profiles (id uuid PRIMARY KEY, active_timer_id uuid, updated_at timestamptz);
            CREATE TABLE tasks (id uuid PRIMARY KEY, project_id uuid, title text, description text,
                priority task_priority, status task_status, due_date timestamptz, assigned_to uuid,
                created_by uuid, created_at timestamptz, updated_at timestamptz);
            CREATE TABLE time_entries (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), task_id uuid REFERENCES tasks,
                user_id uuid REFERENCES profiles, start_time timestamptz NOT NULL, end_time timestamptz,
                description text, is_manual boolean, updated_at timestamptz,
                CHECK (end_time IS NULL OR end_time > start_time));
            GRANT SELECT, UPDATE ON profiles, tasks TO authenticated;
            GRANT SELECT, INSERT, UPDATE ON time_entries TO authenticated;
            ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
            ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
            ALTER TABLE time_entries ENABLE ROW LEVEL SECURITY;
            CREATE POLICY profile_owner ON profiles USING (id = auth.uid());
            CREATE POLICY task_owner ON tasks USING (created_by = auth.uid());
            CREATE POLICY entry_owner ON time_entries FOR SELECT USING (user_id = auth.uid());
            CREATE POLICY entry_insert ON time_entries FOR INSERT WITH CHECK (
                user_id = auth.uid() AND EXISTS (SELECT 1 FROM tasks WHERE id = time_entries.task_id)
            );
            CREATE POLICY entry_update ON time_entries FOR UPDATE USING (user_id = auth.uid());
        `)
        await query('INSERT INTO profiles (id) VALUES ($1)', [user])
        await query('INSERT INTO tasks (id, created_by, description) VALUES ($1, $2, $3), ($4, NULL, $3)', [task, user, legacy, other])
        await migration('add_timer_functions')
        await migration('fix_tasks_rpc_rls')
        await migration('20261204_subtask_timers')
        await db.exec('SET ROLE authenticated')
        await query("SELECT set_config('test.user_id', $1, false)", [user])

        const first = await start(task, 'saved-0')
        await assert.rejects(start(task, 'missing'), /Subtask is unavailable/)
        await assert.rejects(start(other), /row-level security/)
        const [active] = await query('SELECT active_timer_id FROM profiles')
        assert.equal(active.active_timer_id, first)

        const { description, subtasks } = readSubtasks(legacy)
        const edited = serializeSubtasks(description, [subtasks[1], { ...subtasks[0], text: 'Renamed' }])
        await query('UPDATE tasks SET description = $1 WHERE id = $2', [edited, task])
        const second = await start(task, 'saved-1')
        const direct = await start(task)
        assert.deepEqual(await query('SELECT id FROM time_entries WHERE end_time IS NULL'), [{ id: direct }])
        const [order] = await query('SELECT a.end_time <= b.start_time AS sequential FROM time_entries a, time_entries b WHERE a.id = $1 AND b.id = $2', [first, second])
        assert.equal(order.sequential, true)
        await query('SELECT public.stop_timer()')

        for (const [id, seconds] of [[first, 1200], [second, 2400], [direct, 300]]) {
            await query("UPDATE time_entries SET end_time = start_time + $2 * interval '1 second' WHERE id = $1", [id, seconds])
        }
        assert.deepEqual(await query('SELECT * FROM public.get_subtask_timer_totals($1) ORDER BY subtask_id NULLS FIRST', [task]), [
            { subtask_id: null, duration_seconds: 300 },
            { subtask_id: 'saved-0', duration_seconds: 1200 },
            { subtask_id: 'saved-1', duration_seconds: 2400 },
        ])
        const [parent] = await query('SELECT total_duration FROM public.get_tasks_with_duration() WHERE id = $1', [task])
        assert.equal(Number(parent.total_duration), 3900)
    } finally {
        await db.close()
    }
})
