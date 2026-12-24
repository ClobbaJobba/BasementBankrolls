import type { HistoryNight } from '../../api/history';
import { getGame } from '../../games/registry';
import type { ScoreBoardRow } from '../../ui/ScoreBoard';

/** Their result for the whole night, every game added together. */
export function nightResult(n: HistoryNight): number {
  return Object.values(n.results).reduce((sum, c) => sum + c, 0);
}

/** What they put in and took out, from each game's own details: "Buy in (2x) $40.00 · Cash out $65.00". */
export function nightLine(n: HistoryNight, currency: string): string {
  return Object.keys(n.results)
    .flatMap((kind) => {
      try {
        return getGame(kind).postStats?.(n.details[kind] ?? {}, currency, n.results[kind]) ?? [];
      } catch {
        return []; // a game this version of the app doesn't know
      }
    })
    .map((s) => `${s.label} ${s.value}`)
    .join(' · ');
}

/** The scoreboard at the top of someone's history. `total` is how many sessions the group has finished. */
export function historyBoard(nights: HistoryNight[], total: number | null, money: (cents: number) => string): ScoreBoardRow[] {
  const results = nights.map(nightResult);
  const best = Math.max(0, ...results);
  const worst = Math.min(0, ...results);
  const rows: ScoreBoardRow[] = [
    { label: 'Sessions played', value: total !== null && total >= nights.length ? `${nights.length} of ${total}` : String(nights.length) },
  ];
  if (nights.length > 0) rows.push({ label: 'Finished up', value: `${results.filter((r) => r > 0).length} of ${nights.length}` });
  if (best > 0) rows.push({ label: 'Best night', value: money(best), tone: 'win' });
  if (worst < 0) rows.push({ label: 'Worst night', value: money(worst), tone: 'loss' });
  return rows;
}
