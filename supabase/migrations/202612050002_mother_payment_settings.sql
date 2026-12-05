-- TARO22: private mother payment settings.
-- Apply this migration in Supabase SQL Editor before deploying the application.
create table if not exists public.mother_payment_settings (
  mother_id uuid primary key references auth.users(id) on delete cascade,
  bank_name text null check (bank_name is null or char_length(bank_name) <= 80),
  bank_account_name text null check (bank_account_name is null or char_length(bank_account_name) <= 120),
  bank_account_number text null check (bank_account_number is null or char_length(bank_account_number) <= 40),
  promptpay_number text null check (promptpay_number is null or char_length(promptpay_number) <= 30),
  qr_image_url text null,
  payment_instructions text null check (payment_instructions is null or char_length(payment_instructions) <= 500),
  updated_at timestamptz not null default now()
);
alter table public.mother_payment_settings enable row level security;
drop policy if exists "Mother can read own payment settings" on public.mother_payment_settings;
create policy "Mother can read own payment settings" on public.mother_payment_settings for select to authenticated using ((select auth.uid()) = mother_id);
drop policy if exists "Mother can insert own payment settings" on public.mother_payment_settings;
create policy "Mother can insert own payment settings" on public.mother_payment_settings for insert to authenticated with check ((select auth.uid()) = mother_id);
drop policy if exists "Mother can update own payment settings" on public.mother_payment_settings;
create policy "Mother can update own payment settings" on public.mother_payment_settings for update to authenticated using ((select auth.uid()) = mother_id) with check ((select auth.uid()) = mother_id);
grant select, insert, update on public.mother_payment_settings to authenticated;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('taro22-payment-qr', 'taro22-payment-qr', true, 3145728, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

comment on table public.mother_payment_settings is 'Private payment destination settings owned by each TARO22 mother account. Never expose through public profile views.';
