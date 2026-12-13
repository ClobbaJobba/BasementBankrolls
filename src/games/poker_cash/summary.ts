import type { BuyIn, SessionPlayer } from '../../api/types';
import { ledgerDifference } from '../../lib/results';
import { pokerResult } from './results';

export interface PokerPlayerLine {
  player: SessionPlayer;
  buyIns: BuyIn[];
  buyInTotal: number;
  /** Final chip stack, or null if not submitted yet. */
  cashOut: number | null;
  /** Result once the chip stack is in, else null. */
  result: number | null;
}

export interface PokerSummary {
  lines: PokerPlayerLine[];
  /** Total of every buy-in: the money on the table. */
  pot: number;
  /** Everyone has submitted a chip stack. */
  allCashedOut: boolean;
  /** Chip stacks minus buy-ins, once everyone has cashed out (else null). 0 means it adds up. */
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
