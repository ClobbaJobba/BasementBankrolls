import type { BuyIn, PokerEdit } from '../../api/types';

/** The bank being handed from one person to another, until it's done or cleared. */
export interface BankChange {
  id: string;
  fromUser: string;
  fromName: string;
  toUser: string;
  toName: string;
  /** What was sent for the chips still out. */
  cents: number;
  /** app or cash (venmo or zelle on older ones); null when the host asked for them, or nothing had to move. */
  via: string | null;
  /** The new bank becomes the host too. */
  makeHost: boolean;
  status: 'sent' | 'not_arrived' | 'declined';
}

/** What poker loads for a session, under its key in `gameData`. */
export interface PokerData {
  buyIns: BuyIn[];
  /** Corrections, oldest first: removed buy-ins, changed cash-outs, ending with a difference. */
  edits: PokerEdit[];
  /**
   * How cash-outs were paid, by player: the part sent by payment app, the rest being cash. A
   * player who isn't in here isn't marked (or isn't yours to see).
   */
  appPayouts: Record<string, number>;
  /** Credit with this bank, by player: everyone's for whoever runs the session, else your own. */
  tabs: Record<string, PlayerTab>;
  /** The bank changing hands right now, if you're part of it or run the session. */
  bankChange: BankChange | null;
}

/** A player's running tab with the session's bank, in cents. */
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
  return { buyIns: data?.buyIns ?? [], edits: data?.edits ?? [], appPayouts: data?.appPayouts ?? {}, tabs: data?.tabs ?? {}, bankChange: data?.bankChange ?? null };
}
