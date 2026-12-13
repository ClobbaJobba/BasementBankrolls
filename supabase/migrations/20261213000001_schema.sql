-- Task 2: v1 database schema.
--
-- Rules every table follows:
--   * Money is stored as whole cents in bigint columns, never as decimals or floats.
--   * Every row has a uuid id and a created_at timestamp.
--   * Game types are plug-ins: shared tables (sessions, session_results) refer to a
--     game_kind key, so adding a new game type never changes these tables.

create extension if not exists citext with schema extensions;

-- People ------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username extensions.citext not null unique,        -- unique ignoring upper/lower case
  display_name text not null,
  avatar_url text,
  visibility text not null default 'private'
    check (visibility in ('private', 'public')),     -- only 'private' is used in v1
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);

-- Groups ------------------------------------------------------------------

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 60),
  owner_id uuid references public.profiles (id) on delete set null,
  currency char(3) not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  session_starters text not null default 'members'
    check (session_starters in ('members', 'admins')),
  invite_token text not null unique,
  visibility text not null default 'private'
    check (visibility in ('private', 'public')),     -- only 'private' is used in v1
  created_at timestamptz not null default now()
);

create table public.group_members (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  created_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create index group_members_user_idx on public.group_members (user_id);

-- Game types --------------------------------------------------------------

create table public.game_kinds (
  key text primary key,
  label text not null,
  is_side_game boolean not null,
  created_at timestamptz not null default now()
);

insert into public.game_kinds (key, label, is_side_game) values
  ('poker_cash', 'Poker', false),
  ('flips', 'Flips', true);

-- Sessions ----------------------------------------------------------------

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  owner_id uuid references public.profiles (id) on delete set null,
  game_kind text not null default 'poker_cash' references public.game_kinds (key),
  status text not null default 'live' check (status in ('live', 'ended')),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  settings jsonb not null default '{}'::jsonb,       -- game-specific options (e.g. blinds)
  created_at timestamptz not null default now(),
  check ((status = 'ended') = (ended_at is not null))
);

create index sessions_group_started_idx on public.sessions (group_id, started_at desc);

-- One row per person per session. user_id becomes null if the account is deleted;
-- display_name keeps the name readable in group history.
create table public.session_players (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  display_name text not null,
  is_live boolean not null default true,
  cash_out_cents bigint check (cash_out_cents >= 0),  -- final chip stack (poker)
  hidden_from_profile boolean not null default false, -- reserved for the social features
  created_at timestamptz not null default now(),
  unique (session_id, user_id),
  unique (id, session_id)                             -- lets child tables check the session matches
);

-- A user can be live in at most one session at a time.
create unique index session_players_one_live_session
  on public.session_players (user_id) where is_live and user_id is not null;

-- Saved results: one row per player per game type, written when a session ends.
create table public.session_results (
  session_id uuid not null,
  player_id uuid not null,
  game_kind text not null references public.game_kinds (key),
  result_cents bigint not null,
  created_at timestamptz not null default now(),
  primary key (player_id, game_kind),
  foreign key (player_id, session_id)
    references public.session_players (id, session_id) on delete cascade
);

create index session_results_session_idx on public.session_results (session_id);

-- Poker: every individual buy-in or rebuy is its own row (append-only), so two people
-- adding buy-ins at the same moment can never overwrite each other.
create table public.buy_ins (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null,
  player_id uuid not null,
  amount_cents bigint not null check (amount_cents > 0),
  entered_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (player_id, session_id)
    references public.session_players (id, session_id) on delete cascade
);

create index buy_ins_session_idx on public.buy_ins (session_id);

-- Flips: heads-up side bets between two players in the same session.
create table public.flips (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions (id) on delete cascade,
  player_a_id uuid not null,
  player_b_id uuid not null,
  amount_cents bigint not null check (amount_cents > 0),
  winner_id uuid not null,
  entered_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check (player_a_id <> player_b_id),
  check (winner_id in (player_a_id, player_b_id)),
  foreign key (player_a_id, session_id)
    references public.session_players (id, session_id) on delete cascade,
  foreign key (player_b_id, session_id)
    references public.session_players (id, session_id) on delete cascade
);

create index flips_session_idx on public.flips (session_id);

-- Safety ------------------------------------------------------------------

create table public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.profiles (id) on delete set null,
  reported_user_id uuid references public.profiles (id) on delete set null,
  reason text not null check (length(reason) between 1 and 1000),
  created_at timestamptz not null default now()
);

-- Lock every table by default. With row-level security on and no policies yet, the app
-- can't read or write anything directly; Task 3 adds the rules for who can see what.
alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.game_kinds enable row level security;
alter table public.sessions enable row level security;
alter table public.session_players enable row level security;
alter table public.session_results enable row level security;
alter table public.buy_ins enable row level security;
alter table public.flips enable row level security;
alter table public.blocks enable row level security;
alter table public.reports enable row level security;
