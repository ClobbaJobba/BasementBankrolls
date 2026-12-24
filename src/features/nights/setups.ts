import type { ChipStack } from '../../api/chipStacks';
import type { Json } from '../../api/database.types';
import type { NightInput } from '../../api/nights';
import type { GamePreset, MoneyMode } from '../../api/types';
import { withChips } from '../../games/poker_cash/chips';
import type { PokerSettings } from '../../games/poker_cash/settings';
import { getGame } from '../../games/registry';

/** One choice in the Later form's Setup menu. */
export interface NightSetup {
  key: string;
  label: string;
  hint?: string;
  gameKind: string;
  settings: Json;
  presetId: string | null;
  moneyMode: MoneyMode;
  /** Used exactly as it is, chips included, so there are no chips left to pick. */
  whole: boolean;
}

/** An exact setup to offer first: the last game's when scheduling, the night's own when changing it. */
export type KeptSetup = Pick<NightSetup, 'label' | 'gameKind' | 'settings' | 'presetId' | 'moneyMode'>;

export const NO_CHIPS = 'none';

/** The Setup menu: the kept setup, the group's presets, your own, then no preset. */
export function nightSetups(kept: KeptSetup | null, groupPresets: GamePreset[], myPresets: GamePreset[], games: { key: string; label: string }[], currency: string): NightSetup[] {
  const playable = new Set(games.map((g) => g.key));
  const stakes = (gameKind: string, settings: Json) => getGame(gameKind).describeSettings?.(settings, currency);
  const preset = (whose: string) => (p: GamePreset): NightSetup => {
    // Chips are picked per game, never taken from an old preset that still has some.
    const settings = { ...(p.settings as PokerSettings) };
    delete settings.chips;
    return {
      key: p.id,
      label: p.name,
      hint: [stakes(p.game_kind, settings as Json), whose].filter(Boolean).join(' · '),
      gameKind: p.game_kind,
      settings: settings as Json,
      presetId: p.id,
      moneyMode: p.money_mode as MoneyMode,
      whole: false,
    };
  };
  return [
    ...(kept && playable.has(kept.gameKind) ? [{ ...kept, key: 'kept', hint: stakes(kept.gameKind, kept.settings), whole: true }] : []),
    ...groupPresets.filter((p) => playable.has(p.game_kind)).map(preset('group preset')),
    ...myPresets.filter((p) => playable.has(p.game_kind)).map(preset('your preset')),
    ...games.map((g): NightSetup => ({ key: `none:${g.key}`, label: games.length > 1 ? `${g.label}, no preset` : 'No preset', gameKind: g.key, settings: {}, presetId: null, moneyMode: 'bank', whole: false })),
  ];
}

/** What a picked setup and chip stack save as. */
export function setupInput(setup: NightSetup, stack: ChipStack | undefined): Pick<NightInput, 'gameKind' | 'settings' | 'presetId'> {
  const settings = !setup.whole && stack && setup.gameKind === 'poker_cash' ? withChips(setup.settings as PokerSettings, stack.chips) : setup.settings;
  return { gameKind: setup.gameKind, settings: settings as Json, presetId: setup.presetId };
}

/** The next 8 PM that's at least an hour away. */
export function defaultNightTime(now: Date): Date {
  const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 20, 0, 0, 0);
  if (at.getTime() - now.getTime() < 3_600_000) at.setDate(at.getDate() + 1);
  return at;
}

/** The Seats box: blank is no limit. */
export function parseSeats(text: string): { ok: true; seats: number | null } | { ok: false } {
  const t = text.trim();
  if (t === '') return { ok: true, seats: null };
  const seats = /^\d+$/.test(t) ? Number(t) : 0;
  return seats >= 2 && seats <= 50 ? { ok: true, seats } : { ok: false };
}
