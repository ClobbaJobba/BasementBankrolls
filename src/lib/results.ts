import type { GameKind, ResultsByGame } from '../games/types';

/** Which numbers a results screen shows: one game type, or every game added together. */
export type ResultView = GameKind | 'combined';

/** Picks the number to show for a view. A game type with no results counts as 0. */
export function pickResult(byGame: ResultsByGame, view: ResultView): number {
  if (view === 'combined') return Object.values(byGame).reduce((sum, v) => sum + v, 0);
  return byGame[view] ?? 0;
}

/** The toggle options for a results screen: each game type that appears, in first-seen order, then Combined. */
export function resultViews(rows: ResultsByGame[]): ResultView[] {
  const seen: GameKind[] = [];
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      if (!seen.includes(key)) seen.push(key);
    }
  }
  return [...seen, 'combined'];
}

/**
 * Total chip stacks minus total buy-ins for a poker session. 0 means the numbers add up;
 * anything else means someone's buy-in or chip stack is probably wrong. Players who
 * haven't entered a chip stack yet count as 0.
 */
export function ledgerDifference(players: { buyInsCents: number[]; cashOutCents: number | null }[]): number {
  let diff = 0;
  for (const p of players) {
    diff += (p.cashOutCents ?? 0) - p.buyInsCents.reduce((sum, b) => sum + b, 0);
  }
  return diff;
}
