import type { FlipRow } from '../../api/types';
import type { GameModule } from '../types';
import { loadFlips } from './api';
import { FlipsPanel } from './FlipsPanel';
import { flipsResult } from './results';

export const flipsGame: GameModule = {
  key: 'flips',
  label: 'Flips',
  isSideGame: false,
  load: loadFlips,
  realtimeTables: ['flips'],
  Panel: FlipsPanel,
  preview: ({ players, gameData }) => {
    const flips = ((gameData.flips as FlipRow[] | undefined) ?? []).map((f) => ({
      aId: f.player_a_id,
      bId: f.player_b_id,
      winnerId: f.winner_id,
      amountCents: f.amount_cents,
    }));
    return Object.fromEntries(players.map((p) => [p.id, flipsResult(p.id, flips)]));
  },
};
