-- The earlier migrations never granted table privileges to the API roles: they relied on the
-- default privileges an older Supabase project applies automatically. A project created today
-- (for example a new staging database) no longer does that, and every request then fails with
-- "permission denied for table ...". These grants make the schema self-contained.
-- Row level security stays the gate for which rows each role can reach; nothing is revoked, so
-- a database that already has the old defaults behaves exactly as before.

grant usage on schema public to anon, authenticated, service_role;

grant select on all tables in schema public to anon;
grant insert on table public.newsletter_subscribers to anon;

grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;

grant usage, select on all sequences in schema public to anon, authenticated, service_role;

notify pgrst, 'reload schema';
