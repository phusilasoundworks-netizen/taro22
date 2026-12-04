-- TARO22: mother account profile foundation
-- Apply once in Supabase SQL Editor. Does not modify existing tarot/room tables.

create table if not exists public.mother_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  phone_e164 text not null unique
    check (phone_e164 ~ '^[+]66[0-9]{9}$'),
  display_name text not null
    check (char_length(btrim(display_name)) between 1 and 60),
  slug text not null unique
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 3 and 30),
  bio text null
    check (bio is null or char_length(bio) <= 500),
  avatar_url text null,
  line_id text null,
  facebook_url text null,
  tiktok_url text null,
  recovery_email text null,
  recovery_email_verified_at timestamptz null,
  is_published boolean not null default true,
  slug_locked_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.taro22_guard_mother_profile()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.user_id <> old.user_id then
      raise exception 'Account owner cannot be changed';
    end if;
    if new.phone_e164 <> old.phone_e164 then
      raise exception 'Phone number changes are not available yet';
    end if;
    if new.slug <> old.slug then
      raise exception 'Profile URL can only be selected once';
    end if;
    new.updated_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists mother_profiles_guard on public.mother_profiles;
create trigger mother_profiles_guard
before update on public.mother_profiles
for each row execute function public.taro22_guard_mother_profile();

alter table public.mother_profiles enable row level security;

drop policy if exists "Mother can read own profile" on public.mother_profiles;
create policy "Mother can read own profile"
on public.mother_profiles for select
to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "Mother can update own profile" on public.mother_profiles;
create policy "Mother can update own profile"
on public.mother_profiles for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

grant select, update on public.mother_profiles to authenticated;

-- Public-safe projection: never expose phone number, recovery email, or auth user ID.
create or replace view public.mother_public_profiles
with (security_barrier = true)
as
select
  slug,
  display_name,
  bio,
  avatar_url,
  line_id,
  facebook_url,
  tiktok_url
from public.mother_profiles
where is_published = true;

grant select on public.mother_public_profiles to anon, authenticated;

comment on table public.mother_profiles is
'TARO22 mother account profile. Auth identity is stored in auth.users; phone is unique and private.';
comment on view public.mother_public_profiles is
'Public profile fields only. Excludes phone, recovery email, and auth user ID.';
