import { parseMoney } from '../../lib/money';
import { byValue, CHIP_COLORS, MAX_CHIP_COUNT, standardStackCents, type PokerChip } from '../../games/poker_cash/chips';
import { validatePokerSettings, type PokerSettings, type PokerSettingsError } from '../../games/poker_cash/settings';

/** What the preset form's text boxes hold. Money boxes are plain text until saved. */
export interface PresetFormValues {
  name: string;
  variant: string;
  smallBlind: string;
  bigBlind: string;
  defaultBuyIn: string;
  minBuyIn: string;
  maxBuyIn: string;
}

/** One chip colour on the form: its value and standard-stack count, as typed. */
export interface ChipFormRow {
  color: string;
  value: string;
  standard: string;
}

export type PresetFormError = 'name' | 'money' | 'chip_value' | 'chip_count' | PokerSettingsError;
/** Which box a problem belongs to: a text box, or the chip at this index. */
export type PresetFormField = keyof PresetFormValues | `chip:${number}`;

const centsText = (c: number | undefined) => (c === undefined ? '' : (c / 100).toFixed(2));

export function chipRowsFrom(s: PokerSettings): ChipFormRow[] {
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

export function formValuesFrom(name: string, s: PokerSettings): PresetFormValues {
  return {
    name,
    variant: s.variant ?? 'NLH',
    smallBlind: centsText(s.smallBlindCents),
    bigBlind: centsText(s.bigBlindCents),
    defaultBuyIn: centsText(s.defaultBuyInCents),
    minBuyIn: centsText(s.minBuyInCents),
    maxBuyIn: centsText(s.maxBuyInCents),
  };
}

/**
 * Turns the form into settings the database accepts, or the first problem to show.
 * Empty optional boxes are left out; an unreadable amount is a 'money' problem.
 */
export function settingsFromForm(
  v: PresetFormValues,
  chipRows: ChipFormRow[] = [],
): { ok: true; name: string; settings: PokerSettings } | { ok: false; error: PresetFormError; field: PresetFormField } {
  const name = v.name.trim();
  if (name.length < 1 || name.length > 40) return { ok: false, error: 'name', field: 'name' };

  const settings: PokerSettings = { variant: v.variant.trim() };
  const money: [keyof PresetFormValues, keyof PokerSettings, boolean][] = [
    ['smallBlind', 'smallBlindCents', true],
    ['bigBlind', 'bigBlindCents', true],
    ['defaultBuyIn', 'defaultBuyInCents', false],
    ['minBuyIn', 'minBuyInCents', false],
    ['maxBuyIn', 'maxBuyInCents', false],
  ];
  for (const [field, key, required] of money) {
    const text = v[field].trim();
    if (text === '' && !required) continue;
    const r = parseMoney(text);
    if (!r.ok) return { ok: false, error: 'money', field };
    (settings as Record<string, unknown>)[key] = r.cents;
  }
  if (chipRows.length > 0) {
    const chips = chipsFromRows(chipRows);
    if (!chips.ok) return { ok: false, error: chips.error, field: `chip:${chips.index}` };
    settings.chips = chips.chips;
    // With a standard stack, the usual buy-in is what that stack is worth.
    const stack = standardStackCents(chips.chips);
    if (stack !== undefined) settings.defaultBuyInCents = stack;
  }
  const error = validatePokerSettings(settings);
  if (error) {
    const field: Record<PokerSettingsError, PresetFormField> = {
      variant: 'variant',
      small_blind: 'smallBlind',
      big_blind: 'bigBlind',
      default_buy_in: 'defaultBuyIn',
      min_buy_in: 'minBuyIn',
      max_buy_in: 'maxBuyIn',
      max_below_min: 'maxBuyIn',
      chips: 'chip:0',
    };
    return { ok: false, error, field: field[error] };
  }
  return { ok: true, name, settings };
}
