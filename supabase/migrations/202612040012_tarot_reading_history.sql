-- TARO22: retain two reserve cards and persist completed reading records.
alter table public.room_spreads
  add column if not exists completed_at timestamptz,
  add column if not exists reference_code text;

create table if not exists public.tarot_readings (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null unique references public.rooms(id) on delete restrict,
  room_code text not null,
  reference_code text not null unique,
  mother_id uuid not null references public.mother_profiles(user_id) on delete restrict,
  mother_name text,
  mother_phone_e164 text,
  customer_name text,
  customer_phone_e164 text,
  main_cards jsonb not null,
  reserve_cards_remaining jsonb not null default '[]'::jsonb,
  revealed_cards jsonb not null default '[]'::jsonb,
  reading_snapshot jsonb not null,
  status text not null default 'completed' check (status='completed'),
  completed_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists tarot_readings_mother_completed_idx
  on public.tarot_readings(mother_id, completed_at desc);
create index if not exists tarot_readings_customer_phone_idx
  on public.tarot_readings(customer_phone_e164, completed_at desc);
alter table public.tarot_readings enable row level security;
revoke all on public.tarot_readings from anon, authenticated;
grant select, insert, update on public.tarot_readings to service_role;

comment on table public.tarot_readings is
'Private completed TARO22 reading history. Contains customer contact details and the full revealed card snapshot; service-role access only.';
