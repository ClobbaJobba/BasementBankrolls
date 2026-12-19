import type { FlipLogRow } from '../../api/types';
import { formatMoney, moneyTone } from '../../lib/money';
import type { GameModule } from '../types';
import { loadFlipLog } from './api';
import { FlipForm } from './FlipForm';
import { FlipPanel } from './FlipPanel';
import { flipResult } from './results';

/** Flips are logged after the fact: a price, the players and the winner. No live session. */
export const flipsGame: GameModule = {
  key: 'flips',
  label: 'Flips',
  icon: '🪙',
  isSideGame: false,
  liveSessions: false,
  load: loadFlipLog,
  Panel: FlipPanel,
  logEntry: { buttonTitle: 'Log a flip', screenTitle: 'Flip', Form: FlipForm },
  preview: ({ players, gameData }) => {
    const log = gameData.flips as FlipLogRow | null | undefined;
    if (!log) return Object.fromEntries(players.map((p) => [p.id, null]));
    const flip = { priceCents: log.price_cents, winnerId: log.winner_id, playerIds: players.map((p) => p.id) };
    return Object.fromEntries(players.map((p) => [p.id, flipResult(p.id, flip)]));
  },
  detailLine: (detail, currency) =>
    typeof detail.priceCents === 'number' ? `${formatMoney(detail.priceCents, currency)} flip · ${detail.players ?? 0} players` : null,
  postStats: (detail, currency, resultCents) =>
    typeof detail.priceCents === 'number'
      ? [
          { label: 'Flip', value: formatMoney(detail.priceCents, currency) },
          { label: 'Players', value: String(detail.players ?? 0) },
          { label: 'Result', value: formatMoney(resultCents, currency, { sign: true }), tone: moneyTone(resultCents) ?? null },
        ]
      : [],
  recapStake: (detail) => (typeof detail.priceCents === 'number' ? { inCents: detail.priceCents, entries: 1 } : null),
  sessionDetails: ({ players, gameData }) => {
    const log = gameData.flips as FlipLogRow | null | undefined;
    if (!log) return {};
    return Object.fromEntries(players.map((p) => [p.id, { priceCents: log.price_cents, players: players.length }]));
  },
};
