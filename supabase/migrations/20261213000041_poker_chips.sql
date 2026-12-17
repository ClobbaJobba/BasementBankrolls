-- Poker chips: a preset (and so the session started from it) can name the chips its game
-- plays with. settings.chips is an array of {color, valueCents, standardCount?}: what one
-- chip of each colour is worth, and how many a standard buy-in hands out. Buy-ins and
-- cash-outs are still stored as money; the app turns chip counts into cents.
-- Mirrors validChips in src/games/poker_cash/chips.ts.

create function private.valid_poker_chips(p_chips jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  c jsonb;
  v_value bigint;
  v_count bigint;
  v_colors text[] := array[]::text[];
begin
  if jsonb_typeof(p_chips) <> 'array' or jsonb_array_length(p_chips) > 10 then
    return false;
  end if;
  for c in select * from jsonb_array_elements(p_chips) loop
    if jsonb_typeof(c) <> 'object'
       or jsonb_typeof(c->'color') is distinct from 'string'
       or (c->>'color') not in ('white', 'red', 'blue', 'green', 'black', 'purple', 'yellow', 'orange', 'pink', 'gray')
       or (c->>'color') = any (v_colors)
       or jsonb_typeof(c->'valueCents') is distinct from 'number'
       or (c ? 'standardCount' and jsonb_typeof(c->'standardCount') is distinct from 'number') then
      return false;
    end if;
    v_colors := v_colors || (c->>'color');
    begin
      v_value := (c->>'valueCents')::bigint;
      v_count := (c->>'standardCount')::bigint;
    exception when others then
      return false;
    end;
    -- ::bigint would round 1.5, so check the text is a whole number too.
    if v_value <= 0 or (c->>'valueCents') !~ '^\d+$' then return false; end if;
    if v_count is not null and (v_count < 0 or v_count > 10000 or (c->>'standardCount') !~ '^\d+$') then
      return false;
    end if;
  end loop;
  return true;
end;
$$;

-- Same checks as before (..._presets.sql), plus the chips.
create or replace function private.valid_settings_poker_cash(s jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  sb bigint;
  bb bigint;
  dflt bigint;
  mn bigint;
  mx bigint;
begin
  if jsonb_typeof(s) <> 'object' then return false; end if;
  if s = '{}'::jsonb then return true; end if;  -- "custom game": no settings
  if jsonb_typeof(s->'variant') is distinct from 'string' or length(s->>'variant') not between 1 and 20 then
    return false;
  end if;
  begin
    sb := (s->>'smallBlindCents')::bigint;
    bb := (s->>'bigBlindCents')::bigint;
    dflt := (s->>'defaultBuyInCents')::bigint;
    mn := (s->>'minBuyInCents')::bigint;
    mx := (s->>'maxBuyInCents')::bigint;
  exception when others then
    return false;
  end;
  return sb is not null and sb > 0
     and bb is not null and bb >= sb
     and (dflt is null or dflt > 0)
     and (mn is null or mn > 0)
     and (mx is null or mx > 0)
     and (mn is null or mx is null or mx >= mn)
     and (not s ? 'chips' or private.valid_poker_chips(s->'chips'));
end;
$$;
