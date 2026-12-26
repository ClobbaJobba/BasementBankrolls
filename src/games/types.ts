import type { ComponentType, ReactNode } from 'react';

import type { Cohost, GroupRole, MemberView, Session, SessionPlayer } from '../api/types';
import type { SettingRow } from '../ui/SettingRows';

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
  /** Each game's own data (e.g. poker's buy-ins, a flip's price and winner), keyed by game type. */
  gameData: Record<GameKind, unknown>;
  currency: string;
  /** The signed-in user's seat in this session, if they joined. */
  me: SessionPlayer | null;
  /** The signed-in user is the host. */
  isOwner: boolean;
  /** The host's name, when it's known. */
  hostName?: string | null;
  /** Who holds the bank, when it's a bank session and they're known. */
  bankName?: string | null;
  /**
   * The signed-in user is helping run this live session, as a co-host or by holding the bank: they can do what the host does,
   * except approve their own numbers, end it or hand it over.
   */
  isCohost?: boolean;
  /** Everyone co-hosting this session. */
  cohosts?: Cohost[];
  /**
   * What the signed-in user sees of the others' numbers (left out: everything). Below 'full',
   * other players' numbers are missing from `players` and `gameData`, so nothing may be added
   * up across the table. Whoever runs the session always has 'full'.
   */
  numbers?: MemberView;
  /** Where everyone finished, by session_players id, when `numbers` is 'ranks' and it has ended. */
  places?: Record<string, number>;
  /** The signed-in user's saved result, once the session has ended. */
  myResultCents?: number | null;
  /** The signed-in user's id. */
  myUserId?: string | null;
  /** The signed-in user's role in the session's group, once known. */
  groupRole?: GroupRole | null;
  /** Reload everything after a change. */
  refresh(): Promise<void>;
  /**
   * The top of the session's hero card (live badge, who runs it, the clock), drawn by the
   * session screen. A panel shows it at the top of its own hero card.
   */
  hero?: ReactNode;
  /** Opens the add-a-guest sheet, for the host and co-hosts of a live session. */
  onAddGuest?: () => void;
  /**
   * Takes a seat with nothing on it out of a live session, after asking: your own, or
   * anyone's if you run the session. The panel offers it only where the seat is still unused.
   */
  onRemoveSeat?: (player: SessionPlayer) => void;
  /** The host's controls for a live session itself (co-hosts get none). A panel shows them on its Host tab. */
  hostTools?: HostTools;
}

/** What only the host can do to a live session. */
export interface HostTools {
  /** Co-hosts and handing over, as settings a panel lists with its own. */
  cohosts: SettingRow;
  handOver: SettingRow;
  /** Goes on to end the session. The panel first makes sure its own numbers are in. */
  onEnd(): void;
  /** Set while nobody has sat down: there's nothing to end, so the session is cancelled instead. */
  onCancel?: () => void;
}

export interface GameModule {
  key: GameKind;
  /** Name shown to people, e.g. "Poker". */
  label: string;
  /** A symbol beside the name on the New game page, e.g. "♠". */
  icon?: string;
  /**
   * Side games would run alongside a session's main game. None do today: every session
   * plays exactly one game (poker and flips are separate kinds of session).
   */
  isSideGame: boolean;
  /** One line about a session's settings, e.g. "NLH $0.10/$0.20 · buy-in $20.00". */
  describeSettings?(settings: unknown, currency: string): string;
  /**
   * The settings for another session like this one ("Same as last time"), without what a
   * host has to choose afresh each time. Left out: exactly the same.
   */
  settingsForNext?(settings: unknown): unknown;
  /** Loads this game's data for a session (e.g. buy-ins). */
  load?(sessionId: string): Promise<unknown>;
  /** Database tables whose live changes should refresh the session screen. */
  realtimeTables?: string[];
  /** This game's part of the session screen. */
  Panel?: ComponentType<SessionView>;
  /** Each player's result so far for this game, or null where it isn't known yet. */
  preview?(view: Pick<SessionView, 'players' | 'gameData'>): Record<string, number | null>;
  /** How many numbers in a live session wait for you (its host or a co-host) to approve, for Needs you on the Games tab. */
  waitingOnHost?(view: Pick<SessionView, 'session' | 'players' | 'gameData' | 'myUserId'>): number;
  /** Something in a live session only you can answer, as a line for Needs you, or null. */
  askedOfYou?(view: Pick<SessionView, 'session' | 'gameData' | 'myUserId'>): string | null;
  /**
   * False for a game that's only ever logged after the fact, never played as a live
   * session (flips). It isn't offered under Start a session and its page has no timer.
   * Defaults to true.
   */
  liveSessions?: boolean;
  /**
   * For a game that's logged after the fact: the button on the group page (e.g. "Log a
   * flip") and the form it opens. The form gets the group, and a session id when editing.
   */
  logEntry?: { buttonTitle: string; screenTitle: string; Form: ComponentType<LogFormProps> };
  /**
   * One short line for a player on a feed post or profile, from this game's
   * private.profile_detail_<game> in the database, e.g. "In $20.00 · out $35.00".
   */
  detailLine?(detail: Record<string, number | null>, currency: string): string | null;
  /**
   * The labelled numbers across one player's own feed post, from the same details, e.g.
   * poker's Buy in / Cash out. The shared post adds Time played after them. `resultCents`
   * is the player's result in this game, for games with no cash-out to show it by.
   */
  postStats?(detail: Record<string, number | null>, currency: string, resultCents: number): PostStat[];
  /**
   * For the session recap card, from the same details: what this player put in (it adds up
   * to the pot) and how many separate times (poker's buy-ins and rebuys; 1 for a flip).
   */
  recapStake?(detail: Record<string, number | null>): { inCents: number; entries: number } | null;
  /**
   * The same details as private.profile_detail_<game>, worked out from an open session's
   * own data, keyed by session_players id. The session page builds its recap card from these.
   */
  sessionDetails?(view: Pick<SessionView, 'players' | 'gameData'>): Record<string, Record<string, number | null>>;
}

/** One labelled number on a feed post. `tone` colours it as a win or a loss. */
export interface PostStat {
  label: string;
  value: string;
  tone?: 'win' | 'loss' | null;
}

export interface LogFormProps {
  groupId: string;
  /** The session being edited, or null for a new entry. */
  sessionId: string | null;
}
