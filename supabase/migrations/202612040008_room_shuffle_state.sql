alter table public.rooms
  add column if not exists shuffle_count integer not null default 0,
  add column if not exists shuffle_mode text,
  add column if not exists shuffle_started_at timestamptz;

alter table public.rooms
  drop constraint if exists rooms_shuffle_mode_check;

alter table public.rooms
  add constraint rooms_shuffle_mode_check
  check (shuffle_mode is null or shuffle_mode in ('ritual','riffle'));
