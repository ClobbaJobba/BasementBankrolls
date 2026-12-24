import { parseMoney } from '../../lib/money';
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

export type PresetFormError = 'name' | 'money' | PokerSettingsError;
/** Which box a problem belongs to. */
export type PresetFormField = keyof PresetFormValues;

const centsText = (c: number | undefined) => (c === undefined ? '' : (c / 100).toFixed(2));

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
 * Empty optional boxes are left out; an unreadable amount is a 'money' problem. Presets
 * are stakes only: chips are picked per session, so they're never part of a preset.
 */
export function settingsFromForm(
  v: PresetFormValues,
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
      // Neither is on this form.
      chips: 'defaultBuyIn',
      payments: 'defaultBuyIn',
    };
    return { ok: false, error, field: field[error] };
  }
  return { ok: true, name, settings };
}

/**
 * What the form says so far, for the live preview card: every amount that can be read,
 * skipping boxes that are empty or still being typed.
 */
export function previewSettings(v: PresetFormValues): PokerSettings {
  const cents = (text: string) => {
    const r = parseMoney(text.trim());
    return text.trim() !== '' && r.ok ? r.cents : undefined;
  };
  const s: PokerSettings = { variant: v.variant.trim() || undefined };
  const fields: [keyof PresetFormValues, keyof PokerSettings][] = [
    ['smallBlind', 'smallBlindCents'],
    ['bigBlind', 'bigBlindCents'],
    ['defaultBuyIn', 'defaultBuyInCents'],
    ['minBuyIn', 'minBuyInCents'],
    ['maxBuyIn', 'maxBuyInCents'],
  ];
  for (const [field, key] of fields) {
    const c = cents(v[field]);
    if (c !== undefined) (s as Record<string, unknown>)[key] = c;
  }
  return s;
}
