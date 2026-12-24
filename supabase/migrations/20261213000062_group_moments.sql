-- Moments: the swipeable cards on a group's Highlights (Lucas, 2026-12-24). They take the place
-- of the rivalry of the week.
--   * rivalry: two players who've shared at least three nights, one of them in the last 30 days.
--   * comeback: the biggest climb from a low point. In the red then, above even now.
--   * hot: the longest run of winning nights still going, three or more.
-- Each looks at the stretch asked for (the season on now) and falls back to all time when nobody
-- qualifies in it. A run is counted right across seasons. Anything nobody qualifies for is left out.
--
-- What someone can't see on the leaderboard can't be read off a card either. Players whose
-- numbers are hidden never show. Neither does a night with one lone hidden player, whose result
-- could be worked out from the rest: a player with such a night in what their card would show is
-- left out. In a discreet group, places only means just the rivalry (who finished ahead), and
-- your own numbers only means nothing.

drop function public.group_rivalry(uuid, timestamptz, timestamptz);
drop function private.group_rivalry(uuid, uuid, timestamptz, timestamptz);

create function private.group_moment_rivalry(p_group uuid, p_viewer uuid, p_from timestamptz, p_to timestamptz)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with l as (
    select * from private.group_lines(p_group, p_viewer, p_from, p_to)
     where user_id is not null and username is not null and not hidden and not lone_hidden
  ),
  met as (
    select a.user_id as a_id, b.user_id as b_id, a.session_id, a.ended_at, sign(a.cents - b.cents)::int as s, abs(a.cents - b.cents) as gap
      from l a join l b on b.session_id = a.session_id and a.user_id < b.user_id
  ),
  -- The most nights together, and close or one-sided rather than in between.
  pick as (
    select a_id, b_id, count(*) as nights, count(*) filter (where s > 0) as a_wins, count(*) filter (where s < 0) as b_wins, max(ended_at) as last_at
      from met group by a_id, b_id
    having count(*) >= 3 and max(ended_at) >= now() - interval '30 days'
     order by count(*) + 2 * greatest(abs(sum(s)), count(*) - abs(sum(s))) desc, max(ended_at) desc, sum(gap) desc, a_id, b_id
     limit 1
  ),
  side as (select distinct on (user_id) user_id, name, username, avatar from l order by user_id)
  select jsonb_build_object(
           'kind', 'rivalry', 'nights', p.nights, 'lastAt', p.last_at,
           'a', jsonb_build_object('userId', a.user_id, 'name', a.name, 'username', a.username, 'avatar', a.avatar, 'wins', p.a_wins),
           'b', jsonb_build_object('userId', b.user_id, 'name', b.name, 'username', b.username, 'avatar', b.avatar, 'wins', p.b_wins),
           -- Every night they shared, oldest first, and who finished ahead (null for a tie).
           'results', (select jsonb_agg(jsonb_build_object('at', m.ended_at, 'winner', case m.s when 1 then m.a_id when -1 then m.b_id end)
                                        order by m.ended_at, m.session_id)
                         from met m where m.a_id = p.a_id and m.b_id = p.b_id))
    from pick p join side a on a.user_id = p.a_id join side b on b.user_id = p.b_id;
$$;

create function private.group_moment_comeback(p_group uuid, p_viewer uuid, p_from timestamptz, p_to timestamptz)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with l as (select * from private.group_lines(p_group, p_viewer, p_from, p_to)),
  runs as (
    select l.*, sum(cents) over w as total, row_number() over w as n
      from l where user_id is not null and username is not null and not hidden
    window w as (partition by user_id order by ended_at, session_id)
  ),
  lows as (
    -- The last time they were at their lowest.
    select distinct on (user_id) user_id, total as low, n as low_n, ended_at as low_at from runs order by user_id, total, n desc
  ),
  people as (
    select user_id, max(name) as name, max(username) as username, max(avatar) as avatar, count(*) as nights, sum(cents)::bigint as total,
           max(ended_at) as last_at, bool_or(lone_hidden) as unsafe
      from runs group by user_id
  ),
  -- Among everyone on the leaderboard, guests included.
  places as (select user_id, rank() over (order by sum(cents) desc) as place from l where not hidden group by who, user_id)
  select jsonb_build_object(
           'kind', 'comeback',
           'player', jsonb_build_object('userId', p.user_id, 'name', p.name, 'username', p.username, 'avatar', p.avatar),
           'lowCents', w.low, 'lowAt', w.low_at, 'nowCents', p.total,
           'place', case when not (select bool_or(l.lone_hidden) from l) then (select x.place from places x where x.user_id = p.user_id) end,
           -- Nights played since the low point, and where they stood after each night from the start.
           'nightsSince', p.nights - w.low_n,
           'line', (select jsonb_agg(r.total order by r.n) from runs r where r.user_id = p.user_id))
    from people p join lows w on w.user_id = p.user_id
   where w.low < 0 and p.total > 0 and p.last_at >= now() - interval '30 days' and not p.unsafe
   order by p.total - w.low desc, p.last_at desc, p.user_id
   limit 1;
$$;

create function private.group_moment_hot(p_group uuid, p_viewer uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with nights as (
    select l.*, row_number() over (partition by user_id order by ended_at desc, session_id desc) as back
      from private.group_lines(p_group, p_viewer, null, null) l
     where user_id is not null and username is not null and not hidden
  ),
  -- How many nights back the last one they didn't win was.
  ends as (select user_id, coalesce(min(back) filter (where cents <= 0), count(*) + 1) as stop from nights group by user_id),
  runs as (
    select n.user_id, max(n.name) as name, max(n.username) as username, max(n.avatar) as avatar, e.stop,
           count(*) filter (where n.back < e.stop) as wins, sum(n.cents) filter (where n.back < e.stop)::bigint as won,
           max(n.ended_at) as last_at
      from nights n join ends e on e.user_id = n.user_id
     where n.back <= e.stop
     group by n.user_id, e.stop
    having not bool_or(n.lone_hidden)
  )
  select jsonb_build_object(
           'kind', 'hot',
           'player', jsonb_build_object('userId', r.user_id, 'name', r.name, 'username', r.username, 'avatar', r.avatar),
           'wins', r.wins, 'wonCents', r.won,
           -- The night that came before the run, if there was one, then the run, oldest first.
           'nights', (select jsonb_agg(jsonb_build_object('at', n.ended_at, 'cents', n.cents) order by n.back desc)
                        from nights n where n.user_id = r.user_id and n.back <= r.stop))
    from runs r
   where r.wins >= 3 and r.last_at >= now() - interval '30 days'
   order by r.wins desc, r.won desc, r.last_at desc, r.user_id
   limit 1;
$$;

-- The cards someone gets, in order. 'inSpan' says it's from the stretch asked for, not all time.
create function public.group_moments(p_group uuid, p_from timestamptz default null, p_to timestamptz default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.check_can_open_group(p_group);
  v_view text := private.member_view(p_group, v_me);
  v_all boolean := p_from is null and p_to is null;
  v_out jsonb := '[]'::jsonb;
  v_card jsonb;
begin
  if v_view = 'own' then
    return v_out;
  end if;
  v_card := private.group_moment_rivalry(p_group, v_me, p_from, p_to);
  if v_card is not null then
    v_out := v_out || jsonb_build_array(v_card || jsonb_build_object('inSpan', not v_all));
  elsif not v_all then
    v_card := private.group_moment_rivalry(p_group, v_me, null, null);
    if v_card is not null then
      v_out := v_out || jsonb_build_array(v_card || '{"inSpan": false}'::jsonb);
    end if;
  end if;
  if v_view <> 'full' then
    return v_out;
  end if;
  v_card := private.group_moment_comeback(p_group, v_me, p_from, p_to);
  if v_card is not null then
    v_out := v_out || jsonb_build_array(v_card || jsonb_build_object('inSpan', not v_all));
  elsif not v_all then
    v_card := private.group_moment_comeback(p_group, v_me, null, null);
    if v_card is not null then
      v_out := v_out || jsonb_build_array(v_card || '{"inSpan": false}'::jsonb);
    end if;
  end if;
  v_card := private.group_moment_hot(p_group, v_me);
  if v_card is not null then
    v_out := v_out || jsonb_build_array(v_card || '{"inSpan": false}'::jsonb);
  end if;
  return v_out;
end;
$$;

revoke all on function private.group_moment_rivalry(uuid, uuid, timestamptz, timestamptz) from public;
revoke all on function private.group_moment_comeback(uuid, uuid, timestamptz, timestamptz) from public;
revoke all on function private.group_moment_hot(uuid, uuid) from public;
revoke all on function public.group_moments(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.group_moments(uuid, timestamptz, timestamptz) to authenticated;
