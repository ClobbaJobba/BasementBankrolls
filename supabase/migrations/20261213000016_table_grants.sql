-- Explicit table privileges for the Data API roles.
--
-- Until now the app relied on Supabase's "automatically expose new tables" default, which
-- grants table access to anon/authenticated behind the scenes. Newer hosted projects can have
-- that turned off, and then every direct read fails with "permission denied" even though the
-- row-level security policies are fine. Granting explicitly works either way.
--
-- Signed-in users get SELECT only: every table has row-level security, so the policies still
-- decide which rows they see, and all writes go through security definer functions.
-- Signed-out (anon) users get nothing.

grant usage on schema public to authenticated, service_role;

grant select on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

revoke insert, update, delete, truncate, references, trigger on all tables in schema public from authenticated;
revoke all on all tables in schema public from anon;
