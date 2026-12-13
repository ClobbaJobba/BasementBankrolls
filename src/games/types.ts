import type { ComponentType } from 'react';

import type { Session, SessionPlayer } from '../api/types';

/**
 * Game types are plug-ins. Each game (poker, flips, maybe blackjack one day) lives in its
 * own folder under src/games/ and describes itself with a GameModule. Shared code only
 * ever works with GameKind keys and per-game results, never with a specific game.
 */

/** The key of a registered game type, e.g. 'poker_cash' or 'flips'. Matches game_kinds.key in the database. */
export type GameKind = string;

/** A player's results for one session or one period, keyed by game type, in cents. */
export type ResultsByGame = Record<GameKind, number>;

/** Everything the session screen knows, passed to each game's panel. */
export interface SessionView {
  session: Session;
  players: SessionPlayer[];
  /** Each game's own data (e.g. poker's buy-ins, flips' flips), keyed by game type. */
  gameData: Record<GameKind, unknown>;
  currency: string;
  /** The signed-in user's seat in this session, if they joined. */
  me: SessionPlayer | null;
  isOwner: boolean;
  /** Reload everything after a change. */
  refresh(): Promise<void>;
}

export interface GameModule {
  key: GameKind;
  /** Name shown to people, e.g. "Poker". */
  label: string;
  /**
   * Side games would run alongside a session's main game. None do today: every session
   * plays exactly one game (poker and flips are separate kinds of session).
   */
  isSideGame: boolean;
  /** Loads this game's data for a session (e.g. buy-ins). */
  load?(sessionId: string): Promise<unknown>;
  /** Database tables whose live changes should refresh the session screen. */
  realtimeTables?: string[];
  /** This game's part of the session screen. */
  Panel?: ComponentType<SessionView>;
  /** Each player's result so far for this game, or null where it isn't known yet. */
  preview?(view: Pick<SessionView, 'players' | 'gameData'>): Record<string, number | null>;
}
