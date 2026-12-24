import type { FeedPlayer } from '../../api/feed';
import { pickResult } from '../../lib/results';

/**
 * A night's players in the order to list them, each with the place to put beside them (null for
 * none). Best result first, then anyone whose result is hidden. When a discreet group keeps the
 * results from you: by place when it shows places, otherwise you first and no places.
 */
export function inOrder<P extends Pick<FeedPlayer, 'results' | 'statsHidden' | 'place'>>(players: readonly P[]): { player: P; place: number | null }[] {
  if (players.some((p) => p.statsHidden === 'inside')) {
    return [...players]
      .sort((a, b) => (a.place ?? 0) - (b.place ?? 0) || Number(!!a.statsHidden) - Number(!!b.statsHidden))
      .map((player) => ({ player, place: player.place ?? null }));
  }
  return [...players]
    .sort((a, b) => Number(!!a.statsHidden) - Number(!!b.statsHidden) || pickResult(b.results, 'combined') - pickResult(a.results, 'combined'))
    .map((player, i) => ({ player, place: player.statsHidden ? null : i + 1 }));
}
