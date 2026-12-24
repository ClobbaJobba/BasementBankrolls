import type { BuyIn, PokerEdit } from '../../api/types';

/** What poker loads for a session, under its key in `gameData`. */
export interface PokerData {
  buyIns: BuyIn[];
  /** Corrections, oldest first: removed buy-ins, changed cash-outs, ending with a difference. */
  edits: PokerEdit[];
  /** The bank's starting cash. Null when it isn't set, and for anyone not running the session. */
  floatCents: number | null;
  /**
   * How cash-outs were paid, by player: the part sent by payment app, the rest being cash. A
   * player who isn't in here isn't marked (or isn't yours to see).
   */
  appPayouts: Record<string, number>;
  /** Credit with this host, by player: everyone's for whoever runs the session, else your own. */
  tabs: Record<string, PlayerTab>;
}

/** A player's running tab with the session's host, in cents. */
export interface PlayerTab {
  /** The most they may owe. */
  limit: number;
  /** Unpaid from past games. */
  past: number;
  /** Taken off tonight's payout for those past games. */
  taken: number;
}

/** Poker's part of a session's `gameData`, empty when it hasn't loaded. */
export function pokerData(gameData: Record<string, unknown>): PokerData {
  const data = gameData.poker_cash as Partial<PokerData> | null | undefined;
  return { buyIns: data?.buyIns ?? [], edits: data?.edits ?? [], floatCents: data?.floatCents ?? null, appPayouts: data?.appPayouts ?? {}, tabs: data?.tabs ?? {} };
}
