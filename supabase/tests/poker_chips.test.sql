-- Poker chips in preset settings. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(10);

create function pg_temp.ok(p_chips text) returns boolean language sql as $$
  select private.valid_settings_poker_cash(
    jsonb_build_object('variant', 'NLH', 'smallBlindCents', 10, 'bigBlindCents', 20, 'chips', p_chips::jsonb));
$$;

select ok(pg_temp.ok('[{"color": "white", "valueCents": 25, "standardCount": 8}, {"color": "red", "valueCents": 100}]'),
  'a chip set with a standard stack is accepted');
select ok(pg_temp.ok('[]'), 'an empty chip set is accepted');
select ok(private.valid_settings_poker_cash('{"variant": "NLH", "smallBlindCents": 10, "bigBlindCents": 20}'),
  'settings without chips are still accepted');
select ok(not pg_temp.ok('{"color": "red"}'), 'chips must be a list');
select ok(not pg_temp.ok('[{"color": "red", "valueCents": 0}]'), 'a chip must be worth something');
select ok(not pg_temp.ok('[{"color": "red", "valueCents": 1.5}]'), 'a chip is worth whole cents');
select ok(not pg_temp.ok('[{"color": "red", "valueCents": 100}, {"color": "red", "valueCents": 500}]'),
  'each colour is used once');
select ok(not pg_temp.ok('[{"color": "mauve", "valueCents": 100}]'), 'only known colours');
select ok(not pg_temp.ok('[{"color": "red", "valueCents": 100, "standardCount": -1}]'),
  'standard counts cannot be negative');
select ok(not pg_temp.ok('[{"color": "red", "valueCents": "100"}]'), 'values are numbers, not text');

select * from finish();
rollback;
