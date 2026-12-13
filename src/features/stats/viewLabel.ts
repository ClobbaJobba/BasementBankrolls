import { getGame } from '../../games/registry';
import type { ResultView } from '../../lib/results';
import type { DatePreset } from '../../lib/time';

/** "Poker", "Flips", ... or "Combined". Game names come from each game's plug-in. */
export const viewLabel = (v: ResultView) => (v === 'combined' ? 'Combined' : getGame(v).label);

export const DATE_PRESETS: readonly DatePreset[] = ['month', 'year', 'all'];
export const dateLabel = (p: DatePreset) => (p === 'month' ? 'This month' : p === 'year' ? 'This year' : 'All time');

/** The phone's time zone, so "this month" means this month where you are. */
export const deviceTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
