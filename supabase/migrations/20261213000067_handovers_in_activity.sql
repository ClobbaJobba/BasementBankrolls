-- The bank or the host changing hands gets a line in the Activity tab (Lucas, 2026-12-26). Written
-- by a trigger, so every way it can happen is covered.

alter table public.poker_edits
  add column from_name text,
  add column to_name text,
  add column to_user uuid references public.profiles (id) on delete set null;
comment on column public.poker_edits.to_name is 'For bank_changed and host_changed, who took over (from_name is who from).';

alter table public.poker_edits drop constraint poker_edits_kind_check;
alter table public.poker_edits add constraint poker_edits_kind_check
  check (kind in ('buy_in_removed', 'cash_out_undone', 'cash_out_changed', 'ended_with_difference', 'bank_changed', 'host_changed'));

-- Who runs the game isn't a number, so members who only see their own numbers see these too.
create policy "members can read who took over" on public.poker_edits
  for select to authenticated using (kind in ('bank_changed', 'host_changed') and private.is_session_member(session_id));

create function private.log_handover()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.poker_edits (session_id, kind, edited_by, edited_by_name, from_name, to_name, to_user)
  select new.id, c.kind, me.id, coalesce(me.display_name, t.display_name), f.display_name, t.display_name, t.id
    from (values ('host_changed', old.owner_id, new.owner_id),
                 ('bank_changed', private.bank_of(old), private.bank_of(new))) c (kind, from_user, to_user)
    join public.profiles t on t.id = c.to_user
    left join public.profiles f on f.id = c.from_user
    left join public.profiles me on me.id = auth.uid()
   where c.from_user is distinct from c.to_user
     and (c.kind = 'host_changed' or new.money_mode = 'bank');
  return null;
end;
$$;
revoke all on function private.log_handover() from public;
create trigger log_handover after update of owner_id, bank_id on public.sessions
  for each row when (new.status = 'live' and new.game_kind = 'poker_cash')
  execute function private.log_handover();
