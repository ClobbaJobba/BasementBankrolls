export interface FlipLog {
  priceCents: number;
  winnerId: string;
  playerIds: string[];
}

/**
 * A player's result from one flip. Everyone puts in the price and the winner takes the
 * pot, so the winner is up the price times the number of other players, and everyone
 * else is down the price. Players not in the flip are at 0.
 */
export function flipResult(playerId: string, flip: FlipLog): number {
  if (!flip.playerIds.includes(playerId)) return 0;
  if (playerId === flip.winnerId) return flip.priceCents * (flip.playerIds.length - 1);
  return -flip.priceCents;
}

/** The whole pot: the price times the number of players. */
export function flipPot(flip: Pick<FlipLog, 'priceCents' | 'playerIds'>): number {
  return flip.priceCents * flip.playerIds.length;
}
