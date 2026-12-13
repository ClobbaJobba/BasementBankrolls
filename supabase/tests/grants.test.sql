begin;
select plan(4);

create temp view app_tables as
  select c.oid, c.relname, c.relrowsecurity
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r';

-- Every app table has row-level security, so SELECT grants never expose rows by themselves.
select is((select array_agg(relname) from app_tables where not relrowsecurity), null,
  'every public table has row-level security');

select is((select array_agg(relname) from app_tables where not has_table_privilege('authenticated', oid, 'select')), null,
  'signed-in users can SELECT every public table (RLS filters the rows)');

select is((select array_agg(relname) from app_tables
           where has_table_privilege('authenticated', oid, 'insert, update, delete')), null,
  'signed-in users cannot write tables directly (writes go through functions)');

select is((select array_agg(relname) from app_tables where has_table_privilege('anon', oid, 'select')), null,
  'signed-out users cannot read any table');

select * from finish();
rollback;
