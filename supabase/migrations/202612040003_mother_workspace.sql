-- TARO22: mother profile media, service categories, and mother-owned rooms
-- Apply once in Supabase SQL Editor. Existing tarot card records remain untouched.

alter table public.rooms
  add column if not exists mother_id uuid null
    references public.mother_profiles(user_id) on delete set null;

create index if not exists rooms_mother_created_idx
  on public.rooms(mother_id, created_at desc);

create table if not exists public.service_categories (
  category_key text primary key,
  name_th text not null,
  name_en text not null,
  description text,
  is_available boolean not null default false,
  sort_order integer not null default 100
);

insert into public.service_categories(category_key,name_th,name_en,description,is_available,sort_order)
values ('tarot22','ไพ่ยิปซี 22 ใบ','Major Arcana Tarot','การอ่านไพ่ Major Arcana จำนวน 22 ใบ',true,1)
on conflict (category_key) do update set
  name_th=excluded.name_th,name_en=excluded.name_en,
  description=excluded.description,is_available=excluded.is_available,
  sort_order=excluded.sort_order;

create table if not exists public.mother_service_categories (
  mother_id uuid not null references public.mother_profiles(user_id) on delete cascade,
  category_key text not null references public.service_categories(category_key),
  is_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (mother_id,category_key)
);

alter table public.service_categories enable row level security;
alter table public.mother_service_categories enable row level security;

drop policy if exists "Public can read available service categories" on public.service_categories;
create policy "Public can read available service categories"
on public.service_categories for select to anon, authenticated
using (is_available = true);

drop policy if exists "Mother can read own service categories" on public.mother_service_categories;
create policy "Mother can read own service categories"
on public.mother_service_categories for select to authenticated
using ((select auth.uid()) = mother_id);

drop policy if exists "Mother can manage own service categories" on public.mother_service_categories;
create policy "Mother can manage own service categories"
on public.mother_service_categories for all to authenticated
using ((select auth.uid()) = mother_id)
with check ((select auth.uid()) = mother_id);

grant select on public.service_categories to anon, authenticated;
grant select, insert, update, delete on public.mother_service_categories to authenticated;

-- Public bucket for mother profile avatars. Uploads are performed by the authenticated server API.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('mother-avatars','mother-avatars',true,3145728,array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set
  public=true,file_size_limit=3145728,
  allowed_mime_types=array['image/jpeg','image/png','image/webp'];

comment on column public.rooms.mother_id is 'Mother account that created/owns this reading room.';

insert into public.mother_service_categories(mother_id,category_key,is_enabled)
select user_id,'tarot22',true from public.mother_profiles
on conflict (mother_id,category_key) do nothing;
