-- Flips as a single log entry (Lucas, 2026-12-13).
--
-- A flip is no longer a live session with running totals. Someone in a group logs it
-- after the fact: the price to join, who was in it, and who won. The winner takes the
-- whole pot, so with a $20 flip and 4 players the winner is +$60 and everyone else -$20.
--
-- Like personal logs, a flip log is stored as an ended session (game_kind 'flips') with
-- one session_players row per player, plus one flip_logs row holding the price and the
-- winner. That way Bankroll, leaderboards, the feed, photos, notes and deleting all keep
-- working unchanged, and the results are worked out by compute_results_flips like any
-- other game.
--
-- The old live-flips pieces (the pairwise flips table, record_flip, delete_flip and
-- leave_session) are removed. No flips had been recorded with them.

-- A game type can now be "log only": it never runs as a live session.
alter table public.game_kinds add column live_sessions boolean not null default true;
comment on column public.game_kinds.live_sessions is
  'False for games that are only ever logged after the fact (no live session, no presets).';
update public.game_kinds set live_sessions = false where key = 'flips';

-- Starting a session (and saving a preset) checks this through check_main_game.
create or replace function private.check_main_game(p_game_kind text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_live boolean;
begin
  select live_sessions into v_live from public.game_kinds where key = p_game_kind and not is_side_game;
  if not found then
    raise exception 'unknown_game';
  end if;
  if not v_live then
    raise exception 'log_only';
  end if;
end;
$$;

-- The old live flips ---------------------------------------------------------

drop function public.record_flip(uuid, uuid, uuid, bigint, uuid);
drop function public.delete_flip(uuid);
drop function public.leave_session(uuid);
drop table public.flips;

-- Flip logs -------------------------------------------------------------------

create table public.flip_logs (
  session_id uuid primary key references public.sessions (id) on delete cascade,
  price_cents bigint not null check (price_cents > 0),  -- what each player put in
  winner_id uuid not null,
  foreign key (winner_id, session_id) references public.session_players (id, session_id)
);
comment on table public.flip_logs is 'One flip: the price each player paid in and who won the pot.';

alter table public.flip_logs enable row level security;
create policy "members can read flip logs" on public.flip_logs
  for select to authenticated using (private.is_session_member(session_id));
grant select on public.flip_logs to authenticated;

-- The winner takes the pot: + price for every other player. Everyone else is - price.
create or replace function private.compute_results_flips(p_session uuid)
returns table (player_id uuid, result_cents bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select sp.id,
         case when sp.id = f.winner_id
              then f.price_cents * ((select count(*) from public.session_players x where x.session_id = p_session) - 1)
              else -f.price_cents end
    from public.flip_logs f
    join public.session_players sp on sp.session_id = f.session_id
   where f.session_id = p_session;
$$;

-- Shown on profile lines and feed posts: the price and how many were in it.
create function private.profile_detail_flips(p_player uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'priceCents', f.price_cents,
    'players', (select count(*) from public.session_players x where x.session_id = f.session_id)
  )
    from public.session_players sp
    join public.flip_logs f on f.session_id = sp.session_id
   where sp.id = p_player;
$$;

-- Log a new flip (p_session null) or edit one. p_players and p_winner are user ids, and
-- everyone must be in the group. Anyone in the group can log a flip; only whoever logged
-- it, or the group's owner or admins, can edit it. Returns the flip's session id.
create function public.save_flip(
  p_session uuid,
  p_group uuid,
  p_price_cents bigint,
  p_players uuid[],
  p_winner uuid,
  p_played_at timestamptz,
  p_name text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_group uuid := p_group;
  v_session uuid := p_session;
  v_players uuid[];
  v_name text := coalesce(private.clean_text(p_name, 60), 'Flip');
  v_existing public.sessions;
begin
  if v_session is not null then
    select * into v_existing from public.sessions s
     where s.id = v_session and s.game_kind = 'flips'
       and exists (select 1 from public.flip_logs f where f.session_id = s.id)
     for update;
    if not found or not private.is_group_member(v_existing.group_id) then
      raise exception 'not_found';
    end if;
    if v_existing.created_by is distinct from v_me
       and private.my_group_role(v_existing.group_id) not in ('owner', 'admin') then
      raise exception 'not_allowed';
    end if;
    v_group := v_existing.group_id;
  elsif private.my_group_role(v_group) is null
     or (select is_personal from public.groups where id = v_group) then
    raise exception 'not_allowed';
  end if;

  if p_price_cents is null or p_price_cents <= 0 then
    raise exception 'invalid_amount';
  end if;
  if p_played_at is null then
    raise exception 'invalid_times';
  end if;
  select coalesce(array_agg(distinct u), '{}') into v_players
    from unnest(p_players) u where u is not null;
  if cardinality(v_players) < 2 then
    raise exception 'need_two_players';
  end if;
  if exists (
    select 1 from unnest(v_players) u
     where not exists (select 1 from public.group_members m where m.group_id = v_group and m.user_id = u)
  ) then
    raise exception 'not_in_group';
  end if;
  if p_winner is null or not (p_winner = any (v_players)) then
    raise exception 'invalid_winner';
  end if;

  if v_session is null then
    insert into public.sessions (group_id, owner_id, created_by, game_kind, status, started_at, ended_at, name)
    values (v_group, v_me, v_me, 'flips', 'ended', p_played_at, p_played_at, v_name)
    returning id into v_session;
  else
    update public.sessions
       set name = v_name, started_at = p_played_at, ended_at = p_played_at
     where id = v_session;
  end if;

  -- Add anyone new (keeping existing players' notes), then point at the winner, then
  -- remove anyone who's no longer in it.
  insert into public.session_players (session_id, user_id, display_name, is_live, cash_out_approved)
  select v_session, p.id, p.display_name, false, true
    from public.profiles p
   where p.id = any (v_players)
  on conflict (session_id, user_id) do nothing;

  insert into public.flip_logs (session_id, price_cents, winner_id)
  select v_session, p_price_cents, sp.id
    from public.session_players sp where sp.session_id = v_session and sp.user_id = p_winner
  on conflict (session_id) do update set price_cents = excluded.price_cents, winner_id = excluded.winner_id;

  delete from public.session_players
   where session_id = v_session and (user_id is null or not (user_id = any (v_players)));

  perform private.recompute_results(v_session);
  return v_session;
end;
$$;

revoke all on function private.compute_results_flips(uuid) from public;
revoke all on function private.profile_detail_flips(uuid) from public;
revoke all on function public.save_flip(uuid, uuid, bigint, uuid[], uuid, timestamptz, text) from public, anon;
grant execute on function public.save_flip(uuid, uuid, bigint, uuid[], uuid, timestamptz, text) to authenticated;
