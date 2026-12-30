begin;
create or replace function public.reduce_task_duration(p_task uuid, p_seconds numeric)
returns void language plpgsql security invoker set search_path = '' as $$
declare
    entry record;
    remaining numeric := p_seconds;
    duration numeric;
begin
    if auth.uid() is null or remaining is null or remaining <= 0 then
        raise exception 'Ajuste no válido';
    end if;
    for entry in
        select id, start_time, end_time from public.time_entries
        where task_id = p_task and user_id = auth.uid()
          and subtask_id is null and end_time is not null
        order by start_time desc, id for update
    loop
        duration := extract(epoch from entry.end_time - entry.start_time);
        if duration <= remaining then
            delete from public.time_entries where id = entry.id;
        else
            update public.time_entries set end_time = entry.end_time - remaining * interval '1 second'
            where id = entry.id;
        end if;
        if not found then raise exception 'No se pudo ajustar el registro'; end if;
        remaining := remaining - duration;
        exit when remaining <= 0;
    end loop;
    if remaining > 0.5 then
        raise exception 'Solo puedes reducir el tiempo que has registrado directamente en esta tarea.';
    end if;
end $$;
revoke all on function public.reduce_task_duration(uuid,numeric) from public, anon;
grant execute on function public.reduce_task_duration(uuid,numeric) to authenticated;
commit;
