import { formatMoney } from '../../lib/money';

/**
 * Poker chips. A preset can name the chips its game plays with: each colour is worth a set
 * amount, and the standard stack is how many of each colour a usual buy-in hands out. With
 * chips set, buying in starts from the standard stack and cashing out is a count of each
 * colour, which the app turns into money. This mirrors the database check in
 * private.valid_settings_poker_cash.
 */
export interface PokerChip {
  /** A key from CHIP_COLORS, e.g. 'red'. Each colour appears once per game. */
  color: string;
  /** What one chip of this colour is worth, in cents. */
  valueCents: number;
  /** How many of these a standard buy-in gets (0 or left out: none). */
  standardCount?: number;
}

/** How many of each colour, keyed by colour. A missing colour counts as zero. */
export type ChipCounts = Record<string, number>;

/** The chip colours a game can use, in the order they're offered. */
export const CHIP_COLORS = [
  { key: 'white', label: 'White', hex: '#F2F2F2' },
  { key: 'red', label: 'Red', hex: '#D93A3A' },
  { key: 'blue', label: 'Blue', hex: '#2F6FD6' },
  { key: 'green', label: 'Green', hex: '#2E9E55' },
  { key: 'black', label: 'Black', hex: '#1B1B1B' },
  { key: 'purple', label: 'Purple', hex: '#7D4CC2' },
  { key: 'yellow', label: 'Yellow', hex: '#E8C440' },
  { key: 'orange', label: 'Orange', hex: '#E8833A' },
  { key: 'pink', label: 'Pink', hex: '#E77FB3' },
  { key: 'gray', label: 'Gray', hex: '#8E979C' },
] as const;

export const MAX_CHIP_COLORS = 10;
/** The most chips of one colour anyone can enter at once. */
export const MAX_CHIP_COUNT = 10000;

export function chipColor(key: string): { key: string; label: string; hex: string } {
  return CHIP_COLORS.find((c) => c.key === key) ?? { key, label: key, hex: '#8E979C' };
}

/** Chips from the smallest value to the biggest, the order they're always listed in. */
export function byValue<C extends { valueCents: number }>(chips: readonly C[]): C[] {
  return [...chips].sort((a, b) => a.valueCents - b.valueCents);
}

/** The chip set the session or preset plays with, smallest value first, or [] when it has none. */
export function chipsOf(settings: { chips?: PokerChip[] } | null | undefined): PokerChip[] {
  return Array.isArray(settings?.chips) ? byValue(settings.chips) : [];
}

/** What a pile of chips is worth, in cents. */
export function chipTotal(chips: PokerChip[], counts: ChipCounts): number {
  return chips.reduce((sum, c) => sum + c.valueCents * (counts[c.color] ?? 0), 0);
}

/** The standard stack as counts, for pre-filling a buy-in. */
export function standardCounts(chips: PokerChip[]): ChipCounts {
  return Object.fromEntries(chips.map((c) => [c.color, c.standardCount ?? 0]));
}

/** What the standard stack is worth, or undefined when no colour has a standard count. */
export function standardStackCents(chips: PokerChip[]): number | undefined {
  const total = chipTotal(chips, standardCounts(chips));
  return total > 0 ? total : undefined;
}

const validCount = (n: unknown) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= MAX_CHIP_COUNT;

/** True when the database will accept this chip set (an empty one is fine: no chips). */
export function validChips(chips: unknown): boolean {
  if (!Array.isArray(chips)) return false;
  if (chips.length > MAX_CHIP_COLORS) return false;
  const seen = new Set<string>();
  for (const c of chips as Partial<PokerChip>[]) {
    if (!c || typeof c !== 'object') return false;
    if (!CHIP_COLORS.some((k) => k.key === c.color) || seen.has(c.color as string)) return false;
    seen.add(c.color as string);
    if (typeof c.valueCents !== 'number' || !Number.isSafeInteger(c.valueCents) || c.valueCents <= 0) return false;
    if (c.standardCount !== undefined && !validCount(c.standardCount)) return false;
  }
  return true;
}

/** The chips in one short line, e.g. "White $0.25 · Red $1.00". */
export function describeChips(chips: PokerChip[], currency: string): string {
  return byValue(chips).map((c) => `${chipColor(c.color).label} ${formatMoney(c.valueCents, currency)}`).join(' · ');
}

/** A pile of chips in one short line, e.g. "8 white, 4 red", skipping colours with none. */
export function describeCounts(chips: PokerChip[], counts: ChipCounts): string {
  const parts = chips
    .filter((c) => (counts[c.color] ?? 0) > 0)
    .map((c) => `${counts[c.color]} ${chipColor(c.color).label.toLowerCase()}`);
  return parts.length > 0 ? parts.join(', ') : 'No chips';
}

/**
 * Settings with these chips swapped in (a saved chip stack picked when starting a session).
 * With a standard stack, the usual buy-in becomes what it's worth, as on the preset form.
 * Settings with no stakes stay a custom game: just the chips.
 */
export function withChips<S extends { chips?: PokerChip[]; defaultBuyInCents?: number; smallBlindCents?: number }>(
  settings: S,
  chips: PokerChip[],
): S {
  if (settings.smallBlindCents === undefined) return { chips } as S;
  const stack = standardStackCents(chips);
  return { ...settings, chips, ...(stack !== undefined ? { defaultBuyInCents: stack } : {}) };
}
