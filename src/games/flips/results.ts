export interface Flip {
  aId: string;
  bId: string;
  winnerId: string;
  amountCents: number;
}

/** A player's flips result: every flip they won adds the amount, every flip they lost subtracts it. */
export function flipsResult(playerId: string, flips: Flip[]): number {
  let total = 0;
  for (const f of flips) {
    if (f.aId !== playerId && f.bId !== playerId) continue;
    total += f.winnerId === playerId ? f.amountCents : -f.amountCents;
  }
  return total;
}
