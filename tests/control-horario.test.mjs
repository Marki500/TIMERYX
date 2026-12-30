import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'

test('personal shifts protect ownership and close open pauses', async () => {
    const db = new PGlite()
    const call = async (action, id = null) =>
        (await db.query('select personal_shifts($1,$2,0) as result', [action,id])).rows[0].result.rows
    try {
        await db.exec(`create role anon; create role authenticated;
            create schema auth;
            create table auth.users(id uuid primary key);
            insert into auth.users values (gen_random_uuid()), (gen_random_uuid());
            create function auth.uid() returns uuid language sql as
            $$ select current_setting('test.uid')::uuid $$;
            select set_config('test.uid',min(id::text),false) from auth.users;`)
        await db.exec(await readFile(new URL('../migrations/20261230_control_horario.sql', import.meta.url), 'utf8'))
        await db.exec('set role authenticated')
        const [{id}] = await call('start')
        await assert.rejects(call('start'))
        await assert.rejects(call('resume',id))
        await call('pause',id)
        await assert.rejects(call('pause',id))
        await call('resume',id)
        await call('pause',id)
        await db.exec("reset role; select set_config('test.uid',max(id::text),false) from auth.users; set role authenticated")
        assert.deepEqual(await call('history'),[])
        await assert.rejects(call('finish',id))
        await db.exec("reset role; select set_config('test.uid',min(id::text),false) from auth.users; set role authenticated")
        const [row] = await call('finish',id)
        assert.ok(row.finished)
        assert.equal(row.breaks.length,2)
        assert.equal(row.breaks[1].until,row.finished)
        await assert.rejects(call('finish',id))
    } finally {
        await db.close()
    }
})
