-- TARO22: repair the Thai E.164 phone constraint.
-- The previous migration escaped the plus sign twice, rejecting valid +66 numbers.

alter table public.room_members
  drop constraint if exists room_members_phone_e164_format;

alter table public.room_members
  add constraint room_members_phone_e164_format
  check (
    phone_e164 is null
    or phone_e164 ~ '^[+]66[0-9]{9}$'
  );
