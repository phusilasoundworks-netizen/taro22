-- TARO22: allow the server-side room creation API to access rooms.
-- The API uses the service_role key and JWT; RLS remains enabled.
grant select, insert, update, delete on table public.rooms to service_role;
