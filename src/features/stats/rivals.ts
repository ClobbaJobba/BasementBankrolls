import type { BankrollPointRow, RivalRow, RivalrySessionRow } from '../../api/stats';
import { slotStyle, type GraphPerson } from './bankrollGraph';
import { startOfDay } from './bankrollRange';

/** How the Rivals list is ordered: most sessions together, who you beat most, who beats you most. */
export type RivalSort = 'played' | 'beat' | 'lost';
export const RIVAL_SORTS: readonly RivalSort[] = ['played', 'beat', 'lost'];
export const rivalSortLabel: Record<RivalSort, string> = { played: 'Most played', beat: 'You beat', lost: 'Beat you' };

/** "7–4", or "7–4–1" with ties. Wins first, always yours. */
export function recordText(r: { wins: number; losses: number; ties: number }): string {
  return r.ties > 0 ? `${r.wins}–${r.losses}–${r.ties}` : `${r.wins}–${r.losses}`;
}

/**
 * Most played: sessions together, then the most recent. You beat: your record's margin
 * (wins minus losses), then how far your net is above theirs. Beat you: the reverse.
 */
export function sortRivals(rows: RivalRow[], sort: RivalSort): RivalRow[] {
  const edge = (r: RivalRow) => r.wins - r.losses;
  const money = (r: RivalRow) => r.my_net_cents - r.their_net_cents;
  const recent = (a: RivalRow, b: RivalRow) => Date.parse(b.last_played_at) - Date.parse(a.last_played_at);
  return [...rows].sort((a, b) => {
    if (sort === 'played') return b.sessions - a.sessions || recent(a, b) || a.display_name.localeCompare(b.display_name);
    const sign = sort === 'beat' ? 1 : -1;
    return sign * (edge(b) - edge(a)) || sign * (money(b) - money(a)) || b.sessions - a.sessions || a.display_name.localeCompare(b.display_name);
  });
}

/** In "You beat", only people you're ahead of; in "Beat you", only people ahead of you. */
export function rivalsFor(rows: RivalRow[], sort: RivalSort): RivalRow[] {
  const sorted = sortRivals(rows, sort);
  if (sort === 'beat') return sorted.filter((r) => r.wins > r.losses);
  if (sort === 'lost') return sorted.filter((r) => r.losses > r.wins);
  return sorted;
}

/** A rivalry added up for one currency: what the top of the rivalry screen shows. */
export interface RivalrySummary {
  currency: string;
  sessions: number;
  wins: number;
  losses: number;
  ties: number;
  myNetCents: number;
  theirNetCents: number;
  /** Your best night: the session you finished furthest ahead, and by how much. */
  best: { session: RivalrySessionRow; marginCents: number } | null;
  /** Your worst night (marginCents is negative). */
  worst: { session: RivalrySessionRow; marginCents: number } | null;
  lastPlayedAt: string | null;
}

/** Currencies in the shared sessions, most played first. Money in different currencies is never added together. */
export function rivalryCurrencies(rows: RivalrySessionRow[]): string[] {
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(r.currency, (counts.get(r.currency) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([c]) => c);
}

export function summarizeRivalry(rows: RivalrySessionRow[], currency: string): RivalrySummary {
  const mine = rows.filter((r) => r.currency === currency);
  const s: RivalrySummary = {
    currency,
    sessions: mine.length,
    wins: 0,
    losses: 0,
    ties: 0,
    myNetCents: 0,
    theirNetCents: 0,
    best: null,
    worst: null,
    lastPlayedAt: null,
  };
  for (const r of mine) {
    const margin = r.my_result_cents - r.their_result_cents;
    if (margin > 0) s.wins += 1;
    else if (margin < 0) s.losses += 1;
    else s.ties += 1;
    s.myNetCents += r.my_result_cents;
    s.theirNetCents += r.their_result_cents;
    if (margin > 0 && (!s.best || margin > s.best.marginCents)) s.best = { session: r, marginCents: margin };
    if (margin < 0 && (!s.worst || margin < s.worst.marginCents)) s.worst = { session: r, marginCents: margin };
    if (!s.lastPlayedAt || Date.parse(r.ended_at) > Date.parse(s.lastPlayedAt)) s.lastPlayedAt = r.ended_at;
  }
  return s;
}

/** The rival's line on the two-line graph: the first colour after your gold. */
export function rivalPerson(id: string, name: string): GraphPerson {
  return { key: id, name, isMe: false, ...slotStyle(0) };
}

/**
 * The shared sessions as graph rows (one for you, one for them per session), so the
 * bankroll graph's buildLines draws both running totals using only those sessions.
 */
export function rivalryGraphRows(rows: RivalrySessionRow[], rival: { id: string; name: string }): BankrollPointRow[] {
  return rows.flatMap((r) => {
    const base = {
      session_id: r.session_id,
      ended_at: r.ended_at,
      group_id: r.group_id,
      group_name: r.group_name,
      currency: r.currency,
      is_personal: false,
    };
    return [
      { ...base, person_key: 'me', user_id: null, display_name: 'You', is_me: true, result_cents: r.my_result_cents },
      { ...base, person_key: rival.id, user_id: rival.id, display_name: rival.name, is_me: false, result_cents: r.their_result_cents },
    ];
  });
}

/** "You're 7–4 vs Bob", or "You and Bob are level at 3–3". Always from your side. */
export function recordHeadline(s: { wins: number; losses: number; ties: number }, name: string): string {
  const rec = recordText(s);
  if (s.wins === s.losses) return `You and ${name} are level at ${rec}`;
  return `You're ${rec} vs ${name}`;
}

/**
 * The rivalry graph's span: the time frame, or for All time (no from) the day of the first
 * shared session. It ends at the time frame's end, or now if that's sooner.
 */
export function rivalryDomain(
  range: { from?: string; to?: string },
  firstEndedAt: string | undefined,
  now = Date.now(),
): { start: number; end: number } {
  const start = range.from
    ? Date.parse(range.from)
    : firstEndedAt
      ? startOfDay(new Date(firstEndedAt)).getTime()
      : now;
  return { start, end: Math.min(range.to ? Date.parse(range.to) : now, now) };
}
