-- TARO22: allow trusted server APIs to create and inspect room participants.
-- RLS remains enabled; service_role bypasses RLS by design.
grant select, insert, update, delete on table public.room_members to service_role;

-- Keep the privilege explicit for future deployments where the table has identity columns.
grant usage, select on all sequences in schema public to service_role;
