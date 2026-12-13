/**
 * Game types are plug-ins. Each game (poker, flips, maybe blackjack one day) lives in its
 * own folder under src/games/ and describes itself with a GameModule. Shared code only
 * ever works with GameKind keys and per-game results, never with a specific game.
 */

/** The key of a registered game type, e.g. 'poker_cash' or 'flips'. Matches game_kinds.key in the database. */
export type GameKind = string;

/** A player's results for one session or one period, keyed by game type, in cents. */
export type ResultsByGame = Record<GameKind, number>;

export interface GameModule {
  key: GameKind;
  /** Name shown to people, e.g. "Poker". */
  label: string;
  /** Side games (like flips) run alongside a session's main game. */
  isSideGame: boolean;
}
