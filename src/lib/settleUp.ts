/** One player's net for a session, in cents (positive = won). */
export interface Net {
  playerId: string;
  name: string;
  cents: number;
}

/** One payment: `from` pays `to` this many cents. */
export interface Payment {
  from: Net['playerId'];
  fromName: string;
  to: Net['playerId'];
  toName: string;
  cents: number;
}

/**
 * The fewest payments that square everyone up when there's no bank: match the biggest
 * loser with the biggest winner, pay the smaller of the two amounts, and repeat.
 * Each payment settles at least one player, so there are never more than players - 1.
 * Players who broke even don't appear. If the nets don't add up to zero, whatever is
 * left over stays unpaid rather than being invented.
 */
export function settleUp(nets: readonly Net[]): Payment[] {
  // Sort by amount, then name, so the same session always gives the same list.
  // private.settle_up in the database breaks ties the same way, so the debts it makes match.
  const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  const byName = (a: { name: string; playerId: string }, b: { name: string; playerId: string }) =>
    order(a.name.toLowerCase(), b.name.toLowerCase()) || order(a.playerId, b.playerId);
  const owe = nets.filter((n) => n.cents < 0).map((n) => ({ ...n, left: -n.cents }));
  const get = nets.filter((n) => n.cents > 0).map((n) => ({ ...n, left: n.cents }));
  const payments: Payment[] = [];
  for (;;) {
    owe.sort((a, b) => b.left - a.left || byName(a, b));
    get.sort((a, b) => b.left - a.left || byName(a, b));
    const loser = owe[0];
    const winner = get[0];
    if (!loser || !winner || loser.left === 0 || winner.left === 0) break;
    const cents = Math.min(loser.left, winner.left);
    payments.push({ from: loser.playerId, fromName: loser.name, to: winner.playerId, toName: winner.name, cents });
    loser.left -= cents;
    winner.left -= cents;
  }
  // Listed by who pays, so each person's payments sit together.
  return payments.sort((a, b) => a.fromName.localeCompare(b.fromName) || a.from.localeCompare(b.from) || b.cents - a.cents);
}

/** Adds up each player's results across a session's game types (main game plus side games). */
export function netsFromResults(
  results: readonly { player_id: string; result_cents: number }[],
  players: readonly { id: string; display_name: string }[],
): Net[] {
  const totals = new Map<string, number>();
  for (const r of results) totals.set(r.player_id, (totals.get(r.player_id) ?? 0) + r.result_cents);
  return players
    .filter((p) => totals.has(p.id))
    .map((p) => ({ playerId: p.id, name: p.display_name, cents: totals.get(p.id) ?? 0 }));
}
