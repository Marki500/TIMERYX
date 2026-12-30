import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { weekDays, dayBounds, clipTime } from '../lib/utils/timeSlices.ts'

test('Sunday night is split across weeks and months without double counting midnight', () => {
    const start = new Date(2026, 4, 31, 23, 30)
    const end = new Date(2026, 5, 1, 1)
    const minutes = day => clipTime(start.toISOString(), end.toISOString(), ...dayBounds(day)) / 60000
    assert.deepEqual(weekDays(start).map(minutes), [0,0,0,0,0,0,30])
    assert.deepEqual(weekDays(end).map(minutes), [60,0,0,0,0,0,0])
    assert.equal(clipTime(start.toISOString(), dayBounds(end)[0].toISOString(), ...dayBounds(end)), 0)
})

test('reducing direct time rolls back on insufficient hours and preserves subtasks', async () => {
    const db = new PGlite()
    try {
        await db.exec(`create role anon; create role authenticated; create schema auth;
            create function auth.uid() returns uuid language sql as $$ select '00000000-0000-0000-0000-000000000001'::uuid $$;
            create table time_entries(id serial primary key, user_id uuid default auth.uid(), task_id uuid default auth.uid(),
                subtask_id text, start_time timestamptz, end_time timestamptz);
            insert into time_entries(subtask_id,start_time,end_time) values
              (null,now()-interval '2 hours',now()-interval '1 hour'),
              (null,now()-interval '1 hour',now()),
              ('sub',now()-interval '3 hours',now()-interval '2 hours'),
              (null,now(),null);`)
        await db.exec(await readFile(new URL('../migrations/20261231_reduce_task_duration.sql', import.meta.url),'utf8'))
        await assert.rejects(db.exec('select reduce_task_duration(auth.uid(),8000)'))
        assert.equal((await db.query('select * from time_entries')).rows.length,4)
        await db.exec('select reduce_task_duration(auth.uid(),4500)')
        assert.deepEqual((await db.query('select extract(epoch from end_time-start_time)::int as seconds from time_entries order by id')).rows,
            [{seconds:2700},{seconds:3600},{seconds:null}])
    } finally { await db.close() }
})
