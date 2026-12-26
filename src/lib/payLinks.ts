/** What goes in a payment's note: just the date, like "Dec 26". */
export function payNote(when: Date): string {
  return when.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** Cents as the plain number payment apps take: 4000 is "40.00". */
export function plainAmount(cents: number): string {
  return (cents / 100).toFixed(2);
}

/**
 * Links that open Venmo with the person, amount and note filled in; you still press Pay there.
 * `app` opens the Venmo app, and `web` is for when it isn't installed. Venmo doesn't document
 * either one, and never tells us whether the payment went through.
 */
export function venmoLinks(username: string, cents: number, note: string): { app: string; web: string } {
  const who = encodeURIComponent(username);
  const rest = `amount=${plainAmount(cents)}&note=${encodeURIComponent(note)}`;
  return {
    app: `venmo://paycharge?txn=pay&recipients=${who}&${rest}`,
    web: `https://venmo.com/${who}?txn=pay&${rest}`,
  };
}

/** A Zelle phone number the way people write it. An email stays as it is. */
export function showZelle(zelle: string): string {
  return zelle.replace(/^(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3');
}
