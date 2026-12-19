import { byValue, CHIP_COLORS, MAX_CHIP_COUNT, type PokerChip } from '../../games/poker_cash/chips';
import { parseMoney } from '../../lib/money';

/**
 * The chip rows of a saved chip stack or a custom stack built on Start a session, as typed.
 * Chips belong to stacks and sessions, never to presets.
 */

const centsText = (c: number | undefined) => (c === undefined ? '' : (c / 100).toFixed(2));

/** One chip colour on the form: its value and standard-stack count, as typed. */
export interface ChipFormRow {
  color: string;
  value: string;
  standard: string;
}

export function chipRowsFrom(s: { chips?: PokerChip[] }): ChipFormRow[] {
  return byValue(s.chips ?? []).map((c) => ({
    color: c.color,
    value: centsText(c.valueCents),
    standard: c.standardCount ? String(c.standardCount) : '',
  }));
}

/** The colours not used yet, for picking the next chip's colour. */
export function freeChipColors(rows: ChipFormRow[]): (typeof CHIP_COLORS)[number][] {
  return CHIP_COLORS.filter((c) => !rows.some((r) => r.color === c.key));
}

/**
 * The rows in order of value, smallest first. Rows whose value can't be read yet stay
 * at the end, in the order they were added.
 */
export function sortChipRows(rows: ChipFormRow[]): ChipFormRow[] {
  const cents = (r: ChipFormRow) => {
    const v = parseMoney(r.value);
    return v.ok && v.cents > 0 ? v.cents : Infinity;
  };
  return rows
    .map((r, i) => ({ r, i, c: cents(r) }))
    .sort((a, b) => (a.c === b.c ? a.i - b.i : a.c - b.c))
    .map((x) => x.r);
}

/**
 * What the standard stack on the form is worth so far, skipping rows that can't be read
 * yet, or undefined when no row has a standard count (then the usual buy-in is typed).
 */
export function standardStackFromRows(rows: ChipFormRow[]): number | undefined {
  let total = 0;
  let any = false;
  for (const row of rows) {
    const value = parseMoney(row.value);
    const n = /^\d+$/.test(row.standard.trim()) ? Number(row.standard.trim()) : 0;
    if (n > 0) any = true;
    if (value.ok) total += value.cents * n;
  }
  return any ? total : undefined;
}

/** Turns the chip rows into chips, or the first row with a problem. */
export function chipsFromRows(
  rows: ChipFormRow[],
): { ok: true; chips: PokerChip[] } | { ok: false; error: 'chip_value' | 'chip_count'; index: number } {
  const chips: PokerChip[] = [];
  for (const [index, row] of rows.entries()) {
    const value = parseMoney(row.value);
    if (!value.ok || value.cents <= 0) return { ok: false, error: 'chip_value', index };
    const chip: PokerChip = { color: row.color, valueCents: value.cents };
    const text = row.standard.trim();
    if (text !== '') {
      const n = Number(text);
      if (!/^\d+$/.test(text) || n > MAX_CHIP_COUNT) return { ok: false, error: 'chip_count', index };
      if (n > 0) chip.standardCount = n;
    }
    chips.push(chip);
  }
  return { ok: true, chips: byValue(chips) };
}

