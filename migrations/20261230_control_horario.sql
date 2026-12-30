begin;
create table public.work_shifts (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users on delete cascade,
    started timestamptz not null default clock_timestamp(),
    finished timestamptz,
    breaks jsonb not null default '[]'
);
create unique index one_open_shift on public.work_shifts(user_id) where finished is null;
create index shift_history on public.work_shifts(user_id, started desc);
alter table public.work_shifts enable row level security;
revoke all on public.work_shifts from public, anon, authenticated;

create function public.personal_shifts(action text, shift_id uuid, page_offset integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    uid uuid := auth.uid();
    current_shift public.work_shifts;
    stamp timestamptz;
    paused boolean;
begin
    if uid is null then raise exception 'Login required'; end if;
    if action = 'start' then
        insert into public.work_shifts(user_id) values(uid);
    elsif action is distinct from 'history' then
        select * into strict current_shift from public.work_shifts
          where id = shift_id and user_id = uid and finished is null for update;
        stamp := clock_timestamp();
        paused := current_shift.breaks -> -1 -> 'until' = 'null'::jsonb;
        if action = 'pause' and not coalesce(paused,false) then
            current_shift.breaks := current_shift.breaks || jsonb_build_array(jsonb_build_object('since',stamp,'until',null));
        elsif action = 'finish' or (action = 'resume' and paused) then
            if paused then
                current_shift.breaks := jsonb_set(current_shift.breaks,'{-1,until}',to_jsonb(stamp));
            end if;
            if action = 'finish' then current_shift.finished := stamp; end if;
        else
            raise exception 'Invalid transition';
        end if;
        update public.work_shifts set breaks = current_shift.breaks, finished = current_shift.finished
          where id = current_shift.id;
    end if;
    return jsonb_build_object('now',clock_timestamp(),'rows',coalesce((
        select jsonb_agg(s order by s.started desc) from (
            select id,started,finished,breaks from public.work_shifts
            where user_id = uid order by started desc limit 21 offset page_offset
        ) s
    ),'[]'::jsonb));
end $$;
revoke all on function public.personal_shifts(text,uuid,integer) from public,anon;
grant execute on function public.personal_shifts(text,uuid,integer) to authenticated;
commit;
