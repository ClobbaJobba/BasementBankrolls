import type { SessionPlayer, SessionResult } from '../../api/types';
import type { ResultsByGame } from '../../games/types';
import { pickResult } from '../../lib/results';

export interface PlayerResultLine {
  player: SessionPlayer;
  byGame: ResultsByGame;
  total: number;
}

/** Groups a session's saved results by player, biggest winner first. Players with no rows show 0. */
export function resultsByPlayer(players: SessionPlayer[], rows: SessionResult[]): PlayerResultLine[] {
  return players
    .map((player) => {
      const byGame: ResultsByGame = {};
      for (const r of rows) if (r.player_id === player.id) byGame[r.game_kind] = r.result_cents;
      return { player, byGame, total: pickResult(byGame, 'combined') };
    })
    .sort((a, b) => b.total - a.total);
}
