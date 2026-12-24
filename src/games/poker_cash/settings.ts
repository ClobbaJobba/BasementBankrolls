import { formatMoney, formatStakes } from '../../lib/money';
import { PAID_BY, type PaidBy } from './bank';
import { validChips, type PokerChip } from './chips';

/**
 * The settings a poker cash game can carry (stored as JSON on the session and on presets).
 * An empty object means a "custom game" with no fixed stakes. This mirrors the database
 * check private.valid_settings_poker_cash, so the app can explain problems before saving.
 */
export interface PokerSettings {
  variant?: string;
  smallBlindCents?: number;
  bigBlindCents?: number;
  defaultBuyInCents?: number;
  minBuyInCents?: number;
  maxBuyInCents?: number;
  /** The chips this game plays with (see chips.ts). Left out: no chips, money is typed in. */
  chips?: PokerChip[];
  /** The ways of paying the host accepts, for a session with a bank. Left out: DEFAULT_PAYMENTS. */
  payments?: PaidBy[];
}

/** What a bank accepts unless the host says otherwise. Not credit: that's the host's choice, every session. */
export const DEFAULT_PAYMENTS: readonly PaidBy[] = ['cash', 'app'];

/** The ways a buy-in can be paid in this session, in the usual order. */
export function acceptedPayments(s: PokerSettings): readonly PaidBy[] {
  return s.payments ? PAID_BY.filter((p) => s.payments?.includes(p)) : DEFAULT_PAYMENTS;
}

/** The same settings for a new session, with credit off: the host turns that on each time. */
export function withoutCredit({ payments, ...rest }: PokerSettings): PokerSettings {
  const kept = (payments ?? []).filter((p) => p !== 'owed');
  return kept.length > 0 ? { ...rest, payments: kept } : rest;
}

export type PokerSettingsError =
  | 'variant'
  | 'small_blind'
  | 'big_blind'
  | 'default_buy_in'
  | 'min_buy_in'
  | 'max_buy_in'
  | 'max_below_min'
  | 'chips'
  | 'payments';

const positive = (n: number | undefined) => n === undefined || (Number.isSafeInteger(n) && n > 0);

/** Returns the first problem with the settings, or null when the database will accept them. */
export function validatePokerSettings({ payments, ...s }: PokerSettings): PokerSettingsError | null {
  if (payments && (payments.length === 0 || payments.some((p) => !PAID_BY.includes(p)))) return 'payments';
  if (Object.keys(s).length === 0) return null;
  // A custom game that plays with chips (a saved chip stack, no fixed stakes).
  if (Object.keys(s).every((k) => k === 'chips')) return validChips(s.chips) ? null : 'chips';
  const variant = s.variant?.trim() ?? '';
  if (variant.length < 1 || variant.length > 20) return 'variant';
  if (s.smallBlindCents === undefined || !positive(s.smallBlindCents)) return 'small_blind';
  if (s.bigBlindCents === undefined || !positive(s.bigBlindCents) || s.bigBlindCents < s.smallBlindCents) {
    return 'big_blind';
  }
  if (!positive(s.defaultBuyInCents)) return 'default_buy_in';
  if (!positive(s.minBuyInCents)) return 'min_buy_in';
  if (!positive(s.maxBuyInCents)) return 'max_buy_in';
  if (s.minBuyInCents !== undefined && s.maxBuyInCents !== undefined && s.maxBuyInCents < s.minBuyInCents) {
    return 'max_below_min';
  }
  if (s.chips !== undefined && !validChips(s.chips)) return 'chips';
  return null;
}

/**
 * Whether a buy-in breaks the game's limits. The maximum counts for every buy-in, the
 * minimum only for a player's first, so small top-ups are fine. The database refuses the
 * same ones from players; the host can go past a limit after a warning.
 */
export function buyInLimit(s: PokerSettings, cents: number, isFirst: boolean): 'above_max' | 'below_min' | null {
  if (s.maxBuyInCents !== undefined && cents > s.maxBuyInCents) return 'above_max';
  if (isFirst && s.minBuyInCents !== undefined && cents < s.minBuyInCents) return 'below_min';
  return null;
}

/** A one-line description, e.g. "NLH $0.10/$0.20 · buy-in $20.00". */
export function describePokerSettings(s: PokerSettings, currency: string): string {
  if (s.smallBlindCents === undefined || s.bigBlindCents === undefined) return 'Custom game';
  const parts = [`${s.variant ?? ''} ${formatStakes(s.smallBlindCents, s.bigBlindCents, currency)}`.trim()];
  if (s.defaultBuyInCents !== undefined) {
    parts.push(`buy-in ${formatMoney(s.defaultBuyInCents, currency)}`);
  }
  return parts.join(' · ');
}

export const pokerSettingsErrorText: Record<PokerSettingsError, string> = {
  variant: 'Give the game a type, like NLH or PLO (up to 20 characters).',
  small_blind: 'Enter a small blind above zero.',
  big_blind: 'The big blind must be at least the small blind.',
  default_buy_in: 'The usual buy-in must be above zero.',
  min_buy_in: 'The minimum buy-in must be above zero.',
  max_buy_in: 'The maximum buy-in must be above zero.',
  max_below_min: "The maximum buy-in can't be below the minimum.",
  chips: 'Give each chip colour a value above zero, and use each colour once.',
  payments: 'Accept at least one way of paying.',
};
