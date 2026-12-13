import { flipsGame } from './flips';
import { pokerCashGame } from './poker_cash';
import type { GameKind, GameModule } from './types';

const games = new Map<GameKind, GameModule>();

/** Adds a game type. Each game's folder registers itself here; tests can register fakes. */
export function registerGame(game: GameModule): void {
  games.set(game.key, game);
}

registerGame(pokerCashGame);
registerGame(flipsGame);

/** Looks up a game type by key. Throws "unknown_game" for keys the app doesn't know. */
export function getGame(key: GameKind): GameModule {
  const game = games.get(key);
  if (!game) throw new Error(`unknown_game: ${key}`);
  return game;
}

/** Every registered game type, in the order they were registered. */
export function allGames(): GameModule[] {
  return [...games.values()];
}

/** Games that can be started as a live session. */
export function liveGames(): GameModule[] {
  return allGames().filter((g) => g.liveSessions !== false);
}

/** Games that are logged after the fact from the group page. */
export function loggedGames(): GameModule[] {
  return allGames().filter((g) => g.logEntry);
}
