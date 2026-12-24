import type { FeedPost } from '../../api/feed';
import { getGame } from '../../games/registry';
import type { SessionView } from '../../games/types';
import { pickResult } from '../../lib/results';
import { formatDuration } from '../../lib/time';

/** One player as the recap card sees them: a name, their result, and each game's details. */
export interface RecapPlayer {
  name: string;
  resultCents: number;
  /** Each game's details, the same shape as on feed posts (private.profile_detail_<game>). */
  details: Record<string, Record<string, number | null>>;
  /** Their comment on the night (session_players.log), shown under their name on the card. */
  log?: string | null;
}

export interface RecapLine {
  name: string;
  resultCents: number;
  log?: string | null;
}

export interface Recap {
  playerCount: number;
  /** Everything put in, summed from each game's stake. Null when no game says. */
  potCents: number | null;
  /** Up to 3 players who finished up, best first (more when tied for 3rd). */
  winners: RecapLine[];
  /** Whoever lost most (several when tied). Empty when nobody finished down. */
  losers: RecapLine[];
  /** The best comeback among players who bought in more than once. */
  swing: { name: string; inCents: number; entries: number; resultCents: number; log?: string | null } | null;
  /** Nobody won or lost anything. */
  even: boolean;
}

/** How each player put money in, summed across the session's games. */
function stakeOf(p: RecapPlayer): { inCents: number; entries: number } | null {
  let found = false;
  let inCents = 0;
  let entries = 0;
  for (const [kind, detail] of Object.entries(p.details)) {
    let stake: { inCents: number; entries: number } | null | undefined;
    try {
      stake = getGame(kind).recapStake?.(detail);
    } catch {
      stake = null; // a game this version of the app doesn't know
    }
    if (stake) {
      found = true;
      inCents += stake.inCents;
      entries += stake.entries;
    }
  }
  return found ? { inCents, entries } : null;
}

/** The players at the cut-off and everyone tied with the last one kept. */
function topWithTies(sorted: RecapLine[], n: number): RecapLine[] {
  if (sorted.length <= n) return sorted;
  const last = sorted[n - 1].resultCents;
  return sorted.filter((l, i) => i < n || l.resultCents === last);
}

/**
 * The session recap card's numbers. Null for a game with fewer than 2 players (a personal
 * log or a solo session), which gets no card.
 */
export function buildRecap(players: RecapPlayer[]): Recap | null {
  if (players.length < 2) return null;
  const lines = players
    .map((p) => ({ name: p.name, resultCents: p.resultCents, ...(p.log?.trim() ? { log: p.log.trim() } : {}) }))
    .sort((a, b) => b.resultCents - a.resultCents || a.name.localeCompare(b.name));

  const stakes = players.map((p) => ({ p, stake: stakeOf(p) }));
  const known = stakes.filter((s) => s.stake);
  const potCents = known.length > 0 ? known.reduce((sum, s) => sum + (s.stake?.inCents ?? 0), 0) : null;

  const winners = topWithTies(
    lines.filter((l) => l.resultCents > 0),
    3,
  );
  const worst = lines[lines.length - 1].resultCents;
  const losers = worst < 0 ? lines.filter((l) => l.resultCents === worst) : [];

  // The app only knows buy-ins and the final cash-out, not chips during the night. Among
  // players who bought in more than once, the largest cash-out was the biggest climb: down
  // about all their buy-ins before the last one, and finishing at their result.
  let swing: Recap['swing'] = null;
  let bestOut = -Infinity;
  for (const { p, stake } of stakes) {
    if (!stake || stake.entries < 2) continue;
    const out = stake.inCents + p.resultCents;
    if (out > bestOut) {
      bestOut = out;
      swing = {
        name: p.name,
        inCents: stake.inCents,
        entries: stake.entries,
        resultCents: p.resultCents,
        ...(p.log?.trim() ? { log: p.log.trim() } : {}),
      };
    }
  }

  return {
    playerCount: players.length,
    potCents,
    winners,
    losers,
    swing,
    even: lines.every((l) => l.resultCents === 0),
  };
}

/** A feed post's players for the card: everyone on it, including "Unknown Player" redactions. */
export function recapFromPost(post: FeedPost): Recap | null {
  if (post.isPersonal) return null;
  // Some numbers are hidden from you: a card without them would be wrong.
  if ([...post.players, ...(post.others ?? [])].some((p) => p.statsHidden)) return null;
  return buildRecap([
    ...post.players.map((p) => ({ name: p.name, resultCents: pickResult(p.results, 'combined'), details: p.details, log: p.log })),
    ...(post.others ?? []).map((o) => ({ name: o.name, resultCents: pickResult(o.results, 'combined'), details: o.details })),
  ]);
}

/**
 * An ended session's card, from the session page's own data. Each game gives the same
 * details a feed post would have (sessionDetails) and each player's result (preview).
 */
export function recapFromSession(
  view: Pick<SessionView, 'session' | 'players' | 'gameData'>,
  kinds: string[],
  saved: { player_id: string; result_cents: number }[] = [],
): Recap | null {
  if (view.session.status !== 'ended') return null;
  const details: Record<string, Record<string, Record<string, number | null>>> = {};
  const results: Record<string, number> = {};
  for (const kind of kinds) {
    let game;
    try {
      game = getGame(kind);
    } catch {
      continue;
    }
    const byPlayer = game.sessionDetails?.(view) ?? {};
    const preview = game.preview?.(view) ?? {};
    for (const p of view.players) {
      if (byPlayer[p.id]) (details[p.id] ??= {})[kind] = byPlayer[p.id];
      results[p.id] = (results[p.id] ?? 0) + (preview[p.id] ?? 0);
    }
  }
  // The results saved when the session ended win over the games' own sums, as everywhere else.
  if (saved.length > 0) {
    for (const p of view.players) results[p.id] = 0;
    for (const r of saved) results[r.player_id] = (results[r.player_id] ?? 0) + r.result_cents;
  }
  return buildRecap(
    view.players.map((p) => ({ name: p.display_name, resultCents: results[p.id] ?? 0, details: details[p.id] ?? {}, log: p.log })),
  );
}

/** "Friday Crew · Dec 13 · 4h 10m": the group, the day, and how long it ran (left off for a logged game). */
export function recapSubtitle(groupName: string | null, startedAt: string, endedAt: string | null, timeZone?: string): string {
  const day = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone }).format(new Date(startedAt));
  const ran = endedAt && endedAt !== startedAt ? formatDuration(startedAt, endedAt) : null;
  return [groupName, day, ran].filter(Boolean).join(' · ');
}
