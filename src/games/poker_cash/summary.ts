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

/** One number waiting for the host to approve: a player's new buy-ins, or their cash-out. */
export interface PendingApproval {
  line: PokerPlayerLine;
  kind: 'buy_in' | 'cash_out';
  cents: number;
}

/**
 * Everything waiting on whoever runs the table, in seat order. The host's own numbers never
 * wait, and a co-host's own (`viewerUserId`) aren't theirs to approve.
 */
export function pendingApprovals(summary: PokerSummary, hostUserId: string | null, viewerUserId?: string | null): PendingApproval[] {
  return summary.lines.flatMap((line) => {
    if (line.player.user_id && (line.player.user_id === hostUserId || line.player.user_id === viewerUserId)) return [];
    const cents = line.buyIns.filter((b) => !b.approved).reduce((sum, b) => sum + b.amount_cents, 0);
    return [
      ...(cents > 0 ? [{ line, kind: 'buy_in' as const, cents }] : []),
      ...(line.cashOut !== null && !line.approved ? [{ line, kind: 'cash_out' as const, cents: line.cashOut }] : []),
    ];
  });
}

/**
 * Money in the pot that no cash-out has claimed yet: every buy-in minus every cash-out,
 * including any this player already submitted. Negative means the cash-outs add up to
 * more than everyone put in.
 */
export function unaccountedFor(summary: PokerSummary): number {
  return summary.pot - summary.lines.reduce((sum, l) => sum + (l.cashOut ?? 0), 0);
}
