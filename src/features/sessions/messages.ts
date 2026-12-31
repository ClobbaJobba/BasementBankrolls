import { OFFENSIVE_TEXT } from '../../lib/offensive';
import { formatMoney } from '../../lib/money';

/**
 * Asked when the cash-outs don't match the buy-ins: fix the numbers, or end anyway. `note`
 * is what the group said it does about a bank difference, from its house rules.
 */
export function differenceMessage(diffCents: number, currency: string, note?: string | null): string {
  const off = `Cash-outs are ${formatMoney(Math.abs(diffCents), currency)} ${diffCents > 0 ? 'more' : 'less'} than the buy-ins.`;
  return [
    off,
    note?.trim() ? `This group's rule: ${note.trim()}` : null,
    "If you end it anyway, the difference is written in the session's Activity and nobody's result changes.",
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** Friendly text for errors from ending a session. */
export function endErrorMessage(code: string, detail?: string, currency = 'USD'): string {
  switch (code) {
    case 'players_not_cashed_out':
      return `Still waiting on cash-outs from: ${detail ?? 'some players'}. Enter them on each player's card (0 if they busted).`;
    case 'buy_ins_not_approved':
      return `Approve or confirm the buy-ins from: ${detail ?? 'some players'}. They're on the Host tab.`;
    case 'bank_changing':
      return 'The bank is changing hands. Wait for the new bank to answer, or call it off first.';
    case 'ledger_mismatch':
      return differenceMessage(Number(detail ?? 0), currency);
    case 'no_players':
      return "Nobody is at the table. Cancel the session instead.";
    case 'cash_outs_not_approved':
      return `Approve the cash-outs from: ${detail ?? 'some players'}. Tap Approve cash-out on each player's card.`;
    case 'not_allowed':
      return 'Only the person who started the session can end it.';
    case 'session_ended':
      return 'This session has already ended.';
    case 'offensive_words':
      return OFFENSIVE_TEXT;
    default:
      return 'Check your connection and try again.';
  }
}
