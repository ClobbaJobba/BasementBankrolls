import type { FeedFilters } from '../../api/feed';
import { allGames } from '../../games/registry';
import type { DropdownOption } from '../../ui/Dropdown';

/** The key for personal logs among the sources (the rest are group ids). */
export const PERSONAL = 'personal';

/**
 * The filters shared by the You tab's sections. Empty lists mean "any". Sources are personal logs
 * and/or groups: a personal log is never in a group, so they share one menu.
 */
export interface LogFilters {
  gameKinds: string[];
  sources: string[];
}

export const NO_FILTERS: LogFilters = { gameKinds: [], sources: [] };

export function isFiltered(f: LogFilters): boolean {
  return f.gameKinds.length > 0 || f.sources.length > 0;
}

/** The feed's version of the filters. */
export function toFeedFilters(f: LogFilters): FeedFilters {
  return {
    ...(f.gameKinds.length ? { gameKinds: f.gameKinds } : {}),
    ...(f.sources.includes(PERSONAL) ? { personal: true } : {}),
    ...(f.sources.some((s) => s !== PERSONAL) ? { groupIds: f.sources.filter((s) => s !== PERSONAL) } : {}),
  };
}

/** Whether one result passes the filters. */
export function matchesFilters(row: { game_kind: string; is_personal: boolean; group_id: string }, f: LogFilters): boolean {
  if (f.gameKinds.length > 0 && !f.gameKinds.includes(row.game_kind)) return false;
  if (f.sources.length === 0) return true;
  return row.is_personal ? f.sources.includes(PERSONAL) : f.sources.includes(row.group_id);
}

/** Every game type, for the Game types menu. */
export function gameTypeOptions(): DropdownOption[] {
  return allGames().map((g) => ({ key: g.key, label: g.label }));
}

/** Outside games (personal logs), then each of your groups. */
export function sourceOptions(groups: { id: string; name: string }[]): DropdownOption[] {
  return [{ key: PERSONAL, label: 'Outside games', hint: 'Games you added yourself, played outside your groups' }, ...groups.map((g) => ({ key: g.id, label: g.name }))];
}
