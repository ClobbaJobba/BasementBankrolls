import type { BankrollPointRow, BankrollSource } from '../../api/stats';
import { startOfDay } from './bankrollRange';

/** Line colours: you in the app's gold; everyone else takes a numbered slot. Green and red
 *  are left out because they mean win and loss. Only a few hues stay apart for colour-blind
 *  readers, so each slot also has its own dash pattern (5 hues x 4 patterns = 20 looks). */
export const ME_COLOR = '#E3B341';
const HUES = ['#338CED', '#E24D8B', '#00A888', '#9887EF', '#E76624']; // blue, magenta, aqua, violet, orange
const DASHES = [undefined, '7 4', '2 4', '10 4 2 4'];
export function slotStyle(slot: number): { color: string; dash?: string } {
  return { color: HUES[slot % HUES.length], dash: DASHES[slot % DASHES.length] };
}
/** The most friends on the All graph at once. */
export const MAX_FRIENDS = 10;

/** A friend picked for the comparison, and the colour slot they hold. */
export interface ComparedFriend {
  id: string;
  name: string;
  slot: number;
}

/** Adds or removes a friend. A new friend takes the first free slot; past 10 nothing changes.
 *  A friend keeps their slot while they're on the graph, so others never get repainted. */
export function toggleFriend(current: ComparedFriend[], friend: { id: string; name: string }): ComparedFriend[] {
  if (current.some((f) => f.id === friend.id)) return current.filter((f) => f.id !== friend.id);
  if (current.length >= MAX_FRIENDS) return current;
  const used = new Set(current.map((f) => f.slot));
  let slot = 0;
  while (used.has(slot)) slot += 1;
  return [...current, { ...friend, slot }];
}

/** Who a row belongs to. */
export function rowKey(r: BankrollPointRow): string {
  return r.person_key ?? r.user_id ?? `name:${r.display_name}`;
}

/** Someone with a line on the graph. */
export interface GraphPerson {
  key: string;
  name: string;
  isMe: boolean;
  color: string;
  dash?: string;
}

/** You, always first. */
export const ME: GraphPerson = { key: 'me', name: 'You', isMe: true, color: ME_COLOR };

export function friendPeople(friends: ComparedFriend[]): GraphPerson[] {
  return [...friends]
    .sort((a, b) => a.slot - b.slot)
    .map((f) => ({ key: f.id, name: f.name, isMe: false, ...slotStyle(f.slot) }));
}

/** Everyone else who played in the rows (a group's graph), by name, each with a slot. */
export function groupPeople(rows: BankrollPointRow[]): GraphPerson[] {
  const names = new Map<string, string>();
  for (const r of rows) if (!r.is_me) names.set(rowKey(r), r.display_name);
  return [...names.entries()]
    .sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0]))
    .map(([key, name], i) => ({ key, name, isMe: false, ...slotStyle(i) }));
}

/** What the graph shows: everything, all groups, one group, or personal logs. */
export interface GraphFilter {
  source: BankrollSource;
  /** With source 'groups': one group, or null for all of them. */
  groupId?: string | null;
}

export function filterRows(rows: BankrollPointRow[], filter: GraphFilter): BankrollPointRow[] {
  return rows.filter((r) => {
    if (filter.source === 'personal') return r.is_personal;
    if (filter.source === 'groups') return !r.is_personal && (!filter.groupId || r.group_id === filter.groupId);
    return true;
  });
}

/** Currencies in the rows, yours first by how often you played in them. Money in different
 *  currencies is never added together, so the graph shows one at a time. */
export function currenciesIn(rows: BankrollPointRow[]): string[] {
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(r.currency, (counts.get(r.currency) ?? 0) + (r.is_me ? 1000 : 1));
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([c]) => c);
}

export interface GraphPoint {
  /** Milliseconds since 1970. */
  t: number;
  /** Running total in cents. */
  cents: number;
  /** True for a real session (drawn as a dot); false for the start and end of the line. */
  session: boolean;
}

export interface GraphLine {
  id: string;
  name: string;
  isMe: boolean;
  color: string;
  dash?: string;
  points: GraphPoint[];
  totalCents: number;
  sessions: number;
}

/**
 * Each person's running bankroll across [start, end]: it starts at 0, steps by each
 * session's result when the session ended, and carries the final total to the end.
 */
export function buildLines(
  rows: BankrollPointRow[],
  people: GraphPerson[],
  currency: string,
  domain: { start: number; end: number },
): GraphLine[] {
  const inCurrency = rows.filter((r) => r.currency === currency);
  return people.map((person) => {
    const theirs = inCurrency
      .filter((r) => (person.isMe ? r.is_me : !r.is_me && rowKey(r) === person.key))
      .sort((a, b) => Date.parse(a.ended_at) - Date.parse(b.ended_at));
    const points: GraphPoint[] = [{ t: domain.start, cents: 0, session: false }];
    let total = 0;
    for (const r of theirs) {
      total += r.result_cents;
      points.push({ t: Math.min(Math.max(Date.parse(r.ended_at), domain.start), domain.end), cents: total, session: true });
    }
    points.push({ t: domain.end, cents: total, session: false });
    return { id: person.key, name: person.name, isMe: person.isMe, color: person.color, dash: person.dash, points, totalCents: total, sessions: theirs.length };
  });
}

/** Every time a session lands on the graph (any line), oldest first, without repeats. */
export function sessionTimes(lines: GraphLine[]): number[] {
  return [...new Set(lines.flatMap((l) => l.points.filter((p) => p.session).map((p) => p.t)))].sort((a, b) => a - b);
}

/** The session time closest to t, or null when nobody has a session on the graph. */
export function nearestSession(times: number[], t: number): number | null {
  let best: number | null = null;
  for (const s of times) if (best === null || Math.abs(s - t) < Math.abs(best - t)) best = s;
  return best;
}

/** For each line with a session at exactly time t: that session's result (the step it made). */
export function sessionResultsAt(lines: GraphLine[], t: number): Map<string, number> {
  const out = new Map<string, number>();
  for (const l of lines) {
    let delta: number | null = null;
    l.points.forEach((p, i) => {
      if (p.session && p.t === t && i > 0) delta = (delta ?? 0) + p.cents - l.points[i - 1].cents;
    });
    if (delta !== null) out.set(l.id, delta);
  }
  return out;
}

/** Each line's running total at time t (the last session at or before t). */
export function valuesAt(lines: GraphLine[], t: number): { line: GraphLine; cents: number }[] {
  return lines.map((line) => {
    let cents = 0;
    for (const p of line.points) {
      if (p.t > t) break;
      cents = p.cents;
    }
    return { line, cents };
  });
}

/** What each of the line's sessions won or lost (the steps it made), oldest first. */
export function sessionResults(line: GraphLine): { t: number; cents: number }[] {
  const out: { t: number; cents: number }[] = [];
  line.points.forEach((p, i) => {
    if (p.session && i > 0) out.push({ t: p.t, cents: p.cents - line.points[i - 1].cents });
  });
  return out;
}

/** The line's biggest winning and losing sessions (null when it has none of that kind). */
export function bestAndWorst(line: GraphLine): { best: number | null; worst: number | null } {
  const results = sessionResults(line).map((r) => r.cents);
  const best = Math.max(...results.filter((c) => c > 0));
  const worst = Math.min(...results.filter((c) => c < 0));
  return { best: Number.isFinite(best) ? best : null, worst: Number.isFinite(worst) ? worst : null };
}

/** How much the line's total moved after time t (its total minus its total at t). */
export function changeSince(line: GraphLine, t: number): number {
  return line.totalCents - valuesAt([line], t)[0].cents;
}

/** The lines from the highest total down (ties keep their order), each with its place;
 *  people with the same total share a place. */
export function rankLines(lines: GraphLine[]): { line: GraphLine; place: number }[] {
  return [...lines]
    .sort((a, b) => b.totalCents - a.totalCents)
    .map((line, _i, sorted) => ({ line, place: 1 + sorted.filter((o) => o.totalCents > line.totalCents).length }));
}

/** "1st", "2nd", "3rd", "11th". */
export function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  const suffix = teen ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th';
  return `${n}${suffix}`;
}

/** The y range a sparkline is scaled to: the line's own low and high, always including $0. */
export function sparkRange(line: GraphLine): { lo: number; hi: number } {
  const cents = line.points.map((p) => p.cents);
  const lo = Math.min(0, ...cents);
  const hi = Math.max(0, ...cents);
  return lo === hi ? { lo: -100, hi: 100 } : { lo, hi };
}

/** Short money for the high and low labels: "$0", "+$50", "-$1.2k". */
export function axisMoney(cents: number, currency: string): string {
  const symbol = new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 0 })
    .format(0)
    .replace(/[\d.,\s]/g, '');
  const dollars = Math.abs(cents) / 100;
  const body =
    dollars >= 1000
      ? `${(dollars / 1000).toFixed(dollars >= 10000 ? 0 : 1).replace(/\.0$/, '')}k`
      : `${Math.round(dollars * 100) / 100}`;
  const sign = cents > 0 ? '+' : cents < 0 ? '-' : '';
  return `${sign}${symbol}${body}`;
}

/** "Dec 13" or, across years, "Dec 13, 2025". */
export function shortDate(t: number, withYear = false): string {
  return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(withYear ? { year: 'numeric' } : {}) });
}

/**
 * The graph's span: the start of the time frame or, for All time (no start), the day of the
 * first session on it. It ends at the time frame's end, or now if that's sooner.
 */
export function graphDomain(
  range: { from?: string; to?: string },
  firstEndedAt?: string,
  now = Date.now(),
): { start: number; end: number } {
  const start = range.from ? Date.parse(range.from) : firstEndedAt ? startOfDay(new Date(firstEndedAt)).getTime() : now;
  return { start, end: Math.min(range.to ? Date.parse(range.to) : now, now) };
}

/**
 * The graph's title, in the app and on the shared picture: the group's name, who you're
 * up against ("You vs Bob, Amy and 3 more"), or your own name when it's just you.
 */
export function graphTitle(contents: { kind: 'personal'; myName: string } | { kind: 'group'; groupName: string } | { kind: 'friends'; myName: string; friends: string[] }): string {
  if (contents.kind === 'group') return contents.groupName;
  if (contents.kind === 'personal' || contents.friends.length === 0) return contents.myName;
  const shown = contents.friends.slice(0, 3);
  const more = contents.friends.length - shown.length;
  const names = more > 0 ? `${shown.join(', ')} and ${more} more` : shown.length > 1 ? `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}` : shown[0];
  return `You vs ${names}`;
}
