-- Custom leaderboard tiers (Lucas, 2026-12-17). Owners and admins can rename the five
-- leaderboard tiers and change their emoji in Group settings. The tiers themselves are
-- worked out on the phone (src/features/stats/tiers.ts); only the labels are stored here.
--  1. groups.tiers: null for the defaults (Shark, Grinder, Regular, Fish, ATM), or an array
--     of exactly 5 {"name", "badge"} objects, best tier first.
--  2. set_group_tiers, for owners and admins only. null resets to the defaults.

-- 1. Column --------------------------------------------------------------------------

alter table public.groups
  add column tiers jsonb check (tiers is null or (jsonb_typeof(tiers) = 'array' and jsonb_array_length(tiers) = 5));

-- 2. Function ------------------------------------------------------------------------

-- Sets a group's tier names and emoji, best first. Names are trimmed and must be 1 to 20
-- characters; each badge must be 1 to 16 characters (an emoji can take several). null resets.
create function public.set_group_tiers(p_group uuid, p_tiers jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_clean jsonb := '[]'::jsonb;
  v_item jsonb;
  v_name text;
  v_badge text;
begin
  perform private.require_user();
  if coalesce(private.my_group_role(p_group), '') not in ('owner', 'admin') then
    raise exception 'not_allowed';
  end if;
  if p_tiers is null then
    update public.groups set tiers = null where id = p_group;
    return;
  end if;
  if jsonb_typeof(p_tiers) <> 'array' or jsonb_array_length(p_tiers) <> 5 then
    raise exception 'invalid_tiers';
  end if;
  for v_item in select value from jsonb_array_elements(p_tiers) loop
    if jsonb_typeof(v_item) <> 'object'
       or jsonb_typeof(v_item -> 'name') is distinct from 'string'
       or jsonb_typeof(v_item -> 'badge') is distinct from 'string' then
      raise exception 'invalid_tiers';
    end if;
    v_name := trim(v_item ->> 'name');
    v_badge := trim(v_item ->> 'badge');
    if length(v_name) not between 1 and 20 or length(v_badge) not between 1 and 16 then
      raise exception 'invalid_tiers';
    end if;
    v_clean := v_clean || jsonb_build_array(jsonb_build_object('name', v_name, 'badge', v_badge));
  end loop;
  update public.groups set tiers = v_clean where id = p_group;
end;
$$;

revoke all on function public.set_group_tiers(uuid, jsonb) from public, anon;
grant execute on function public.set_group_tiers(uuid, jsonb) to authenticated;
