-- Slurs and threats are refused wherever other people would read them; table talk isn't.
begin;
create extension if not exists pgtap with schema extensions;

select plan(18);

select ok(private.has_offensive_words('you faggot!'), 'a slur');
select ok(private.has_offensive_words('F4GG0T'), 'with numbers for letters');
select ok(private.has_offensive_words('big_faggot_99'), 'inside a username');
select ok(private.has_offensive_words('bigfaggot99'), 'even run together');
select ok(private.has_offensive_words('two whores'), 'a plural');
select ok(private.has_offensive_words('go kill   yourself'), 'a phrase');
select ok(not private.has_offensive_words('What the fuck, that river was bullshit'), 'swearing at the river is fine');
select ok(not private.has_offensive_words('Spicy hand, grape soda, Scunthorpe, got wet back home, brag headline'), 'ordinary words that contain one are fine');
select ok(not private.has_offensive_words(null) and not private.has_offensive_words(''), 'nothing is fine');

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'a@test.local');
select set_config('role', 'authenticated', true),
       set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated"}', true);
select throws_ok($$ select public.claim_username('faggot1', 'Alice') $$, 'P0001', 'offensive_words', 'not as a username');
select throws_ok($$ select public.claim_username('alice', 'Hitler') $$, 'P0001', 'offensive_words', 'or a display name');
select lives_ok($$ select public.claim_username('alice', 'Alice') $$, 'a normal name is fine');
select throws_ok($$ select public.set_bio('kys') $$, 'P0001', 'offensive_words', 'not in a bio');
select throws_ok($$ select public.create_group('Hitler club') $$, 'P0001', 'offensive_words', 'or a group name');
select lives_ok($$ select public.create_group('Friday') $$, 'a normal group is fine');
select throws_ok($$ select public.save_personal_log(null, 'Casino', now() - interval '3 hours', now(), 1000, 2000, 'kys dealer') $$, 'P0001', 'offensive_words', 'or the note on a new log');
select throws_ok($$ select * from private.blocked_words $$, '42501', null, 'nobody can read the list');

-- Something written before a word was added doesn't get in the way of other changes.
select set_config('role', 'postgres', true);
insert into private.blocked_words (word) values ('friday');
select lives_ok($$ update public.groups set name = name, description = 'Cards' $$, 'an old name does not block an edit');

select * from finish();
rollback;
