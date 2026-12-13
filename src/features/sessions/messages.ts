/** Friendly text for errors from ending a session. */
export function endErrorMessage(code: string, detail?: string): string {
  switch (code) {
    case 'players_not_cashed_out':
      return `Still waiting on cash-outs from: ${detail ?? 'some players'}. Enter them on each player's card (0 if they busted).`;
    case 'cash_outs_not_approved':
      return `Approve the cash-outs from: ${detail ?? 'some players'}. Tap Approve on each player's card.`;
    case 'not_allowed':
      return 'Only the person who started the session can end it.';
    case 'session_ended':
      return 'This session has already ended.';
    default:
      return 'Check your connection and try again.';
  }
}
