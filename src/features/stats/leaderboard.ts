import type { LeaderboardDbRow, MyTotalsDbRow } from '../../api/stats';
import type { ResultsByGame } from '../../games/types';
import { pickResult, type ResultView } from '../../lib/results';

export interface LeaderboardEntry {
  /** null for a deleted account (kept by its saved name). */
  userId: string | null;
  displayName: string;
  sessionsPlayed: number;
  byGame: ResultsByGame;
}

/** Turns one-row-per-game into one row per player. */
export function pivotLeaderboard(rows: LeaderboardDbRow[]): LeaderboardEntry[] {
  const byPlayer = new Map<string, LeaderboardEntry>();
  for (const r of rows) {
    const key = r.user_id ?? `deleted:${r.display_name}`;
    const entry = byPlayer.get(key) ?? {
      userId: r.user_id,
      displayName: r.display_name,
      sessionsPlayed: r.sessions_played,
      byGame: {},
    };
    entry.byGame[r.game_kind] = (entry.byGame[r.game_kind] ?? 0) + (r.result_cents ?? 0);
    byPlayer.set(key, entry);
  }
  return [...byPlayer.values()];
}

/** Biggest winner first for the chosen view (a game type, or Combined). Ties go by name. */
export function sortLeaderboard(entries: LeaderboardEntry[], view: ResultView): LeaderboardEntry[] {
  return [...entries].sort(
    (a, b) => pickResult(b.byGame, view) - pickResult(a.byGame, view) || a.displayName.localeCompare(b.displayName),
  );
}

export interface CurrencyTotal {
  currency: string;
  byGame: ResultsByGame;
}

/**
 * Adds up your results across groups. Money in different currencies is never added
 * together: you get one total per currency, the most-used first.
 */
export function totalsByCurrency(rows: MyTotalsDbRow[]): CurrencyTotal[] {
  const map = new Map<string, { total: CurrencyTotal; groups: Set<string> }>();
  for (const r of rows) {
    const item = map.get(r.currency) ?? { total: { currency: r.currency, byGame: {} }, groups: new Set<string>() };
    item.total.byGame[r.game_kind] = (item.total.byGame[r.game_kind] ?? 0) + r.result_cents;
    item.groups.add(r.group_id);
    map.set(r.currency, item);
  }
  return [...map.values()].sort((a, b) => b.groups.size - a.groups.size).map((i) => i.total);
}
