import type { BankrollPointRow, BankrollSource } from '../../api/stats';

/** Line colours: you in the app's gold, then up to 4 friends. Each friend keeps their slot
 *  while they're on the graph, so adding or removing someone never repaints the others. */
export const ME_COLOR = '#E3B341';
export const FRIEND_SLOTS = [
  { color: '#338CED', dash: undefined }, // blue, solid
  { color: '#E24D8B', dash: '7 4' }, // magenta, dashed
  { color: '#00A888', dash: '2 4' }, // aqua, dotted
  { color: '#9887EF', dash: '10 4 2 4' }, // violet, dash-dot
] as const;
export const MAX_FRIENDS = FRIEND_SLOTS.length;

/** A friend picked for the comparison, and the colour slot they hold. */
export interface ComparedFriend {
  id: string;
  name: string;
  slot: number;
}

/** Adds or removes a friend. A new friend takes the first free slot; past 4 nothing changes. */
export function toggleFriend(current: ComparedFriend[], friend: { id: string; name: string }): ComparedFriend[] {
  if (current.some((f) => f.id === friend.id)) return current.filter((f) => f.id !== friend.id);
  if (current.length >= MAX_FRIENDS) return current;
  const used = new Set(current.map((f) => f.slot));
  const slot = FRIEND_SLOTS.findIndex((_s, i) => !used.has(i));
  return [...current, { ...friend, slot }];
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

/** The groups you played in (not personal logs), most played first, for the group picker. */
export function myGroups(rows: BankrollPointRow[]): { id: string; name: string }[] {
  const counts = new Map<string, { id: string; name: string; n: number }>();
  for (const r of rows) {
    if (!r.is_me || r.is_personal) continue;
    const g = counts.get(r.group_id) ?? { id: r.group_id, name: r.group_name, n: 0 };
    g.n += 1;
    counts.set(r.group_id, g);
  }
  return [...counts.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)).map(({ id, name }) => ({ id, name }));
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
  people: { me: { id: string; name: string }; friends: ComparedFriend[] },
  currency: string,
  domain: { start: number; end: number },
): GraphLine[] {
  const inCurrency = rows.filter((r) => r.currency === currency);
  const make = (id: string, name: string, isMe: boolean, color: string, dash?: string): GraphLine => {
    const mine = inCurrency
      .filter((r) => (isMe ? r.is_me : r.user_id === id))
      .sort((a, b) => Date.parse(a.ended_at) - Date.parse(b.ended_at));
    const points: GraphPoint[] = [{ t: domain.start, cents: 0, session: false }];
    let total = 0;
    for (const r of mine) {
      total += r.result_cents;
      points.push({ t: Math.min(Math.max(Date.parse(r.ended_at), domain.start), domain.end), cents: total, session: true });
    }
    points.push({ t: domain.end, cents: total, session: false });
    return { id, name, isMe, color, dash, points, totalCents: total, sessions: mine.length };
  };
  return [
    make(people.me.id, people.me.name, true, ME_COLOR),
    ...[...people.friends]
      .sort((a, b) => a.slot - b.slot)
      .map((f) => make(f.id, f.name, false, FRIEND_SLOTS[f.slot].color, FRIEND_SLOTS[f.slot].dash)),
  ];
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

/** Round axis steps (1, 2 or 5 times a power of ten), always including 0. */
export function niceTicks(minCents: number, maxCents: number, target = 4): number[] {
  const lo = Math.min(0, minCents);
  const hi = Math.max(0, maxCents);
  if (lo === hi) return [-1000, 0, 1000];
  const rough = (hi - lo) / target;
  const pow = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= rough) ?? 10 * pow;
  const ticks: number[] = [];
  for (let v = Math.floor(lo / step) * step; v <= Math.ceil(hi / step) * step + step / 2; v += step) ticks.push(Math.round(v));
  return ticks;
}

/** Short money for axis labels: "$0", "+$50", "-$1.2k". */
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

/** The graph runs from the start of the time frame to its end, or to now if that's sooner. */
export function graphDomain(range: { from: string; to?: string }, now = Date.now()): { start: number; end: number } {
  return { start: Date.parse(range.from), end: Math.min(range.to ? Date.parse(range.to) : now, now) };
}
