-- TARO22: server-side API writes the default core service using the service_role key.
-- Keep RLS enabled; service_role is used only by trusted Pages Functions.
grant usage on schema public to service_role;
grant select, insert, update, delete
  on table public.mother_service_categories
  to service_role;
