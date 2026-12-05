-- TARO22: store customer contact details for room participation.
-- Apply once in Supabase SQL Editor.

alter table public.room_members
  add column if not exists phone_e164 text;

alter table public.room_members
  add constraint room_members_phone_e164_format
  check (phone_e164 is null or phone_e164 ~ '^\\+66[0-9]{9}$');

comment on column public.room_members.phone_e164 is
'Customer contact phone supplied when joining a TARO22 reading room. Keep private; never expose through public room queries.';
