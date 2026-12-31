-- Apple asks apps where people see each other's writing to filter objectionable words (App
-- Review guideline 1.2). Slurs, threats and sexual abuse are refused wherever other people would
-- read them; ordinary swearing at the poker table is fine.
--
-- The list is a table, so a word can be added or taken off in the SQL editor without an app update:
--   insert into private.blocked_words (word) values ('...');

create table private.blocked_words (
  -- Lower case letters, digits and spaces.
  word text primary key check (word = lower(word) and word ~ '^[a-z0-9 ]+$'),
  -- Also refused inside a longer word (for usernames). Only for ones no ordinary word contains.
  anywhere boolean not null default false
);
comment on table private.blocked_words is 'Words nobody can put in a name, comment, note or group page. See private.has_offensive_words.';
alter table private.blocked_words enable row level security;
revoke all on private.blocked_words from public, anon, authenticated;

insert into private.blocked_words (word, anywhere) values
  ('nigger', true), ('nigga', true), ('faggot', true), ('fag', false), ('kike', false), ('chink', false),
  ('gook', false), ('spic', false), ('wetback', false), ('beaner', false), ('coon', false), ('paki', false),
  ('raghead', false), ('towelhead', false), ('tranny', false), ('shemale', true), ('retard', false),
  ('retarded', false), ('cunt', false), ('whore', false), ('slut', false), ('rape', false), ('raped', false),
  ('rapist', false), ('raping', false), ('molest', false), ('pedophile', true), ('paedophile', true),
  ('pedo', false), ('child porn', false), ('kiddie porn', false), ('heil hitler', false), ('hitler', true),
  ('kys', false), ('kill yourself', false), ('kill urself', false);

-- Whether any of it is on the list: whole words (and their plurals) with the usual number-for-letter
-- swaps undone, or anywhere at all for the ones marked so.
create function private.has_offensive_words(p_text text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from private.blocked_words w,
           (values (lower(p_text)), (translate(lower(p_text), '013457@$', 'oieastas'))) t (raw),
           lateral (select regexp_replace(t.raw, '[^a-z0-9]+', ' ', 'g') as words) c
     where c.words ~ ('\m' || w.word || '(s|es)?\M')
        or (w.anywhere and strpos(replace(c.words, ' ', ''), w.word) > 0)
  );
$$;

-- For a trigger: the columns to check are its arguments. Only what's new or changed is checked,
-- so something written before a word was added never blocks an unrelated edit.
create function private.refuse_offensive_words()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_new jsonb := to_jsonb(new);
  v_old jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
  v_column text;
begin
  foreach v_column in array tg_argv loop
    if (v_new ->> v_column) is distinct from (v_old ->> v_column) and private.has_offensive_words(v_new ->> v_column) then
      raise exception 'offensive_words';
    end if;
  end loop;
  return new;
end;
$$;

create trigger refuse_offensive_words before insert or update of username, display_name, bio on public.profiles
  for each row execute function private.refuse_offensive_words('username', 'display_name', 'bio');
create trigger refuse_offensive_words before insert or update of body on public.post_comments
  for each row execute function private.refuse_offensive_words('body');
create trigger refuse_offensive_words before insert or update of log, post_title on public.session_players
  for each row execute function private.refuse_offensive_words('log', 'post_title');
create trigger refuse_offensive_words before insert or update of name on public.sessions
  for each row execute function private.refuse_offensive_words('name');
create trigger refuse_offensive_words before insert or update of name, description, house_rules, bank_difference_note on public.groups
  for each row execute function private.refuse_offensive_words('name', 'description', 'house_rules', 'bank_difference_note');
create trigger refuse_offensive_words before insert or update of display_name on public.group_guests
  for each row execute function private.refuse_offensive_words('display_name');
create trigger refuse_offensive_words before insert or update of place, note on public.game_nights
  for each row execute function private.refuse_offensive_words('place', 'note');
create trigger refuse_offensive_words before insert or update of name on public.seasons
  for each row execute function private.refuse_offensive_words('name');

revoke all on function private.has_offensive_words(text) from public;
revoke all on function private.refuse_offensive_words() from public;
