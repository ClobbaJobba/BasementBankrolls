-- Task 5: claiming a username. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(11);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.local');

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated"}';

select is(
  (select username::text from public.claim_username('  Lucas_W ', 'Lucas')),
  'lucas_w',
  'a username is trimmed and stored in lower case'
);
select is(
  (select display_name from public.profiles where id = '00000000-0000-0000-0000-00000000000a'),
  'Lucas',
  'the display name is saved'
);
select is(
  (select username::text from public.claim_username('lucas_two', 'Lucas W')),
  'lucas_two',
  'claiming again changes your own username'
);

select throws_ok($$ select public.claim_username('ab', 'X') $$, 'P0001', 'invalid_username', 'too short is rejected');
select throws_ok($$ select public.claim_username('1abc', 'X') $$, 'P0001', 'invalid_username', 'must start with a letter');
select throws_ok($$ select public.claim_username('bad name', 'X') $$, 'P0001', 'invalid_username', 'spaces are rejected');
select throws_ok($$ select public.claim_username('admin', 'X') $$, 'P0001', 'invalid_username', 'reserved names are rejected');
select throws_ok($$ select public.claim_username('basement_poker', 'X') $$, 'P0001', 'invalid_username', 'so is the app''s own name');
select throws_ok($$ select public.claim_username('lucas', '   ') $$, 'P0001', 'invalid_display_name', 'a blank display name is rejected');

reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000b", "role": "authenticated"}';
select throws_ok(
  $$ select public.claim_username('LUCAS_TWO', 'Copycat') $$,
  'P0001', 'username_taken',
  'someone else''s username is taken, whatever the case'
);
reset role;

set local role anon;
select throws_ok($$ select public.claim_username('ghost', 'Ghost') $$, '42501', null, 'signed-out users cannot claim a username');
reset role;

select * from finish();
rollback;
