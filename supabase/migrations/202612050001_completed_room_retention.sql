-- TARO22: retain completed reading results; automatically purge operational room data.
-- Completed room sessions are retained for 24 hours after completion, not creation.
-- Active rooms are never purged by age.

alter table public.rooms
  add column if not exists completed_at timestamptz,
  add column if not exists purge_after timestamptz;

-- Give legacy completed rooms a fresh 24-hour grace period after this migration.
-- This avoids immediately deleting existing sessions during rollout.
update public.rooms
set completed_at = coalesce(completed_at, now()),
    purge_after = coalesce(purge_after, coalesce(completed_at, now()) + interval '24 hours')
where status = 'completed';

create index if not exists rooms_completed_purge_idx
  on public.rooms(purge_after)
  where status = 'completed' and purge_after is not null;

-- Keep the completed reading snapshot even after its temporary room is removed.
alter table public.tarot_readings
  alter column room_id drop not null;

alter table public.tarot_readings
  drop constraint if exists tarot_readings_room_id_fkey;

alter table public.tarot_readings
  add constraint tarot_readings_room_id_fkey
  foreign key (room_id) references public.rooms(id) on delete set null;

-- Phone numbers are not part of the reading result and should not be copied
-- into the long-lived reading archive.
alter table public.tarot_readings
  drop column if exists mother_phone_e164,
  drop column if exists customer_phone_e164;

create or replace function public.taro22_cleanup_completed_rooms()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted bigint;
begin
  delete from public.rooms r
  where r.status = 'completed'
    and r.purge_after is not null
    and r.purge_after <= now()
    -- Never remove the operational room until its permanent result snapshot exists.
    and exists (
      select 1
      from public.tarot_readings tr
      where tr.room_id = r.id
        and tr.status = 'completed'
    );

  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function public.taro22_cleanup_completed_rooms() from public, anon, authenticated;

-- Supabase Cron runs the cleanup inside Postgres every 15 minutes.
create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

select cron.unschedule(jobid)
from cron.job
where jobname = 'taro22-cleanup-completed-rooms';

select cron.schedule(
  'taro22-cleanup-completed-rooms',
  '*/15 * * * *',
  $$select public.taro22_cleanup_completed_rooms();$$
);

-- Cron run metadata is operational noise too; retain only the last 7 days.
select cron.unschedule(jobid)
from cron.job
where jobname = 'taro22-cleanup-cron-history';

select cron.schedule(
  'taro22-cleanup-cron-history',
  '20 3 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '7 days';$$
);

comment on column public.rooms.completed_at is
'TARO22 room completion timestamp. Null while the room is active.';
comment on column public.rooms.purge_after is
'Operational room data may be deleted after this time; only set after a completed result is archived.';
comment on function public.taro22_cleanup_completed_rooms() is
'Deletes only completed operational rooms past purge_after that already have a retained tarot_readings snapshot. Active rooms are never deleted by age.';
