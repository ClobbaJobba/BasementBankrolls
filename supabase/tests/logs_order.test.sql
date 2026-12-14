-- Logs in the order they were made. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(5);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'a@test.local');
insert into public.profiles (id, username, display_name) values ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice');
insert into public.groups (id, name, owner_id, invite_token, currency, is_personal) values
  ('10000000-0000-0000-0000-000000000001', 'Personal', '00000000-0000-0000-0000-00000000000a', 't1', 'USD', true);
insert into public.group_members (group_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'owner');

-- Log A was made first, with times on Dec 10 evening. Log B was made later, with no times,
-- so it's stored at midday on Dec 10: it ended "earlier" than A but was made after it.
insert into public.sessions (id, group_id, owner_id, status, started_at, ended_at, created_at) values
  ('20000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a',
   'ended', '2026-12-10 20:00Z', '2026-12-11 01:00Z', '2026-12-11 02:00Z'),
  ('20000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a',
   'ended', '2026-12-10 12:00Z', '2026-12-10 12:00Z', '2026-12-12 09:00Z');
insert into public.session_players (id, session_id, user_id, display_name, is_live) values
  ('30000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'Alice', false),
  ('30000000-0000-0000-0000-00000000000b', '20000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000a', 'Alice', false);

select set_config('role', 'authenticated', true);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

select is((public.feed(null, 20, 'people', '00000000-0000-0000-0000-00000000000a') -> 0 ->> 'endedAt')::timestamptz,
  '2026-12-10 12:00Z'::timestamptz, 'your logs: the one made most recently comes first');
select is((public.feed(null, 20, 'people', '00000000-0000-0000-0000-00000000000a') -> 0 ->> 'sortAt')::timestamptz,
  '2026-12-12 09:00Z'::timestamptz, 'sortAt is when it was made');
select is(jsonb_array_length(public.feed('2026-12-12 09:00Z', 20, 'people', '00000000-0000-0000-0000-00000000000a')), 1,
  'the next page starts after the last one shown');
select is((public.feed('2026-12-12 09:00Z', 20, 'people', '00000000-0000-0000-0000-00000000000a') -> 0 ->> 'endedAt')::timestamptz,
  '2026-12-11 01:00Z'::timestamptz, 'and holds the older log');
-- The Feed's own list (no user) still goes by when each game ended.
select is((public.feed(null, 20, 'people') -> 0 ->> 'endedAt')::timestamptz,
  '2026-12-11 01:00Z'::timestamptz, 'the Feed still goes by when the game ended');

select * from finish();
rollback;
