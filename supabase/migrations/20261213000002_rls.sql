-- Task 3: who can see what (row-level security policies).
--
-- The rule for v1: you can read everything inside a group you belong to, and nothing
-- in groups you don't. Signed-in users can see basic profiles (username, display name,
-- avatar) so they can find each other. There are NO insert/update/delete policies:
-- every change goes through database functions (added in later tasks) that check the
-- rules first and run with elevated rights.

create schema if not exists private;
grant usage on schema private to authenticated;

-- True when the signed-in user is a member of the given group.
-- "security definer" lets it read group_members without tripping over that table's own
-- policy (which would otherwise call this function again, forever).
create function private.is_group_member(p_group uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.group_members m
    where m.group_id = p_group and m.user_id = (select auth.uid())
  );
$$;

-- True when the signed-in user is a member of the group a session belongs to.
create function private.is_session_member(p_session uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.sessions s
    join public.group_members m on m.group_id = s.group_id
    where s.id = p_session and m.user_id = (select auth.uid())
  );
$$;

revoke all on function private.is_group_member(uuid) from public;
revoke all on function private.is_session_member(uuid) from public;
grant execute on function private.is_group_member(uuid) to authenticated;
grant execute on function private.is_session_member(uuid) to authenticated;

-- Profiles and game types: visible to anyone signed in.
create policy "signed-in users can read profiles" on public.profiles
  for select to authenticated using (true);

create policy "signed-in users can read game types" on public.game_kinds
  for select to authenticated using (true);

-- Groups and everything inside them: members only.
create policy "members can read their groups" on public.groups
  for select to authenticated using (private.is_group_member(id));

create policy "members can read their group's members" on public.group_members
  for select to authenticated using (private.is_group_member(group_id));

create policy "members can read their group's sessions" on public.sessions
  for select to authenticated using (private.is_group_member(group_id));

create policy "members can read session players" on public.session_players
  for select to authenticated using (private.is_session_member(session_id));

create policy "members can read session results" on public.session_results
  for select to authenticated using (private.is_session_member(session_id));

create policy "members can read buy-ins" on public.buy_ins
  for select to authenticated using (private.is_session_member(session_id));

create policy "members can read flips" on public.flips
  for select to authenticated using (private.is_session_member(session_id));

-- Blocks: you only see the ones you made. Reports: never readable from the app.
create policy "users can read their own blocks" on public.blocks
  for select to authenticated using (blocker_id = (select auth.uid()));
