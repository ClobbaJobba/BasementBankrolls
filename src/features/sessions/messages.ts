import { formatMoney } from '../../lib/money';

/** Friendly text for errors from ending a session. */
export function endErrorMessage(code: string, detail?: string, currency = 'USD'): string {
  switch (code) {
    case 'players_not_cashed_out':
      return `Still waiting on cash-outs from: ${detail ?? 'some players'}. Enter them on each player's card (0 if they busted).`;
    case 'buy_ins_not_approved':
      return `Approve the buy-ins from: ${detail ?? 'some players'}. Tap Approve buy-ins on each player's card.`;
    case 'ledger_mismatch': {
      const diff = Number(detail ?? 0);
      return `Cash-outs are ${formatMoney(Math.abs(diff), currency)} ${diff > 0 ? 'more' : 'less'} than the buy-ins. Fix the numbers so they match, then end the session.`;
    }
    case 'cash_outs_not_approved':
      return `Approve the cash-outs from: ${detail ?? 'some players'}. Tap Approve cash-out on each player's card.`;
    case 'not_allowed':
      return 'Only the person who started the session can end it.';
    case 'session_ended':
      return 'This session has already ended.';
    default:
      return 'Check your connection and try again.';
  }
}
