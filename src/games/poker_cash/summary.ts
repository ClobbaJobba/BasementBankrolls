import type { BuyIn, SessionPlayer } from '../../api/types';
import { ledgerDifference } from '../../lib/results';
import { pokerResult } from './results';

export interface PokerPlayerLine {
  player: SessionPlayer;
  buyIns: BuyIn[];
  buyInTotal: number;
  /** The cash-out (what their chips were worth when they left), or null if not submitted yet. */
  cashOut: number | null;
  /** True once the session's host has approved the cash-out. */
  approved: boolean;
  /** Result once the cash-out is in, else null. */
  result: number | null;
}

export interface PokerSummary {
  lines: PokerPlayerLine[];
  /** Total of every buy-in: the money on the table. */
  pot: number;
  /** Everyone has submitted a cash-out. */
  allCashedOut: boolean;
  /** Cash-outs minus buy-ins, once everyone has cashed out (else null). 0 means it adds up. */
  difference: number | null;
}

export function summarizePoker(players: SessionPlayer[], buyIns: BuyIn[]): PokerSummary {
  const lines = players.map((player) => {
    const mine = buyIns.filter((b) => b.player_id === player.id);
    const amounts = mine.map((b) => b.amount_cents);
    const cashOut = player.cash_out_cents;
    return {
      player,
      buyIns: mine,
      buyInTotal: amounts.reduce((s, a) => s + a, 0),
      cashOut,
      approved: cashOut !== null && player.cash_out_approved,
      result: cashOut === null ? null : pokerResult(amounts, cashOut),
    };
  });
  const allCashedOut = players.length > 0 && players.every((p) => p.cash_out_cents !== null);
  return {
    lines,
    pot: lines.reduce((s, l) => s + l.buyInTotal, 0),
    allCashedOut,
    difference: allCashedOut
      ? ledgerDifference(lines.map((l) => ({ buyInsCents: l.buyIns.map((b) => b.amount_cents), cashOutCents: l.cashOut })))
      : null,
  };
}

/**
 * Money in the pot that no cash-out has claimed yet, leaving out this player's own
 * cash-out (so changing a cash-out shows what's free for them). Negative means the
 * other cash-outs already add up to more than everyone put in.
 */
export function unaccountedFor(summary: PokerSummary, playerId: string): number {
  const claimed = summary.lines
    .filter((l) => l.player.id !== playerId)
    .reduce((sum, l) => sum + (l.cashOut ?? 0), 0);
  return summary.pot - claimed;
}
