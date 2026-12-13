/** A poker player's result: their final chip stack minus everything they bought in for. */
export function pokerResult(buyInsCents: number[], cashOutCents: number): number {
  return cashOutCents - buyInsCents.reduce((sum, b) => sum + b, 0);
}
