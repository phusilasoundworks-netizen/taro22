-- TARO22: automatically register customers when they join a mother's room.
-- Customer records are scoped to each mother. A phone number may have a separate
-- customer relationship with another mother; histories are never shared by default.
-- Phone numbers collected at room join are UNVERIFIED until a future OTP flow.

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  mother_id uuid not null references public.mother_profiles(user_id) on delete cascade,
  phone_e164 text not null check (phone_e164 ~ '^\+66[0-9]{9}$'),
  display_name text not null check (char_length(trim(display_name)) between 1 and 60),
  phone_verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (mother_id, phone_e164)
);

create index if not exists customers_mother_updated_idx
  on public.customers(mother_id, updated_at desc);

alter table public.room_members
  add column if not exists customer_id uuid references public.customers(id) on delete set null;

create index if not exists room_members_customer_idx
  on public.room_members(customer_id);

alter table public.tarot_readings
  add column if not exists customer_id uuid references public.customers(id) on delete set null;

create index if not exists tarot_readings_customer_completed_idx
  on public.tarot_readings(customer_id, completed_at desc);

alter table public.customers enable row level security;
revoke all on public.customers from anon, authenticated;
grant select, insert, update on public.customers to service_role;
grant update on public.room_members to service_role;
grant update on public.tarot_readings to service_role;

comment on table public.customers is
'Customer profile scoped to one mother. Phone is unverified at registration; OTP is required before customer self-service history access.';
comment on column public.customers.phone_verified_at is
'Null until the customer successfully verifies this phone number using OTP.';
comment on column public.room_members.customer_id is
'Links this room visit to the customer profile for this room owner/mother.';
comment on column public.tarot_readings.customer_id is
'Links the retained reading result to the customer profile. Access remains scoped by mother_id.';
