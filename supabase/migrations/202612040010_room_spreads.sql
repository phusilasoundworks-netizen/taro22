-- TARO22 shared spread state for mother/customer reading experience.
create table if not exists public.room_spreads (
  room_id uuid primary key references public.rooms(id) on delete cascade,
  main_cards jsonb not null default '[]'::jsonb,
  reserve_cards jsonb not null default '[]'::jsonb,
  target_position smallint,
  phase text not null default 'placing' check (phase in ('placing','reading','completed')),
  revealed_cards jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  constraint room_spreads_target_range check (target_position is null or target_position between 1 and 10)
);
alter table public.room_spreads enable row level security;
revoke all on public.room_spreads from anon, authenticated;
grant select, insert, update, delete on public.room_spreads to service_role;
