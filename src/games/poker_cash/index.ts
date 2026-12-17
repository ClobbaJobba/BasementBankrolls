import type { BuyIn } from '../../api/types';
import { formatMoney } from '../../lib/money';
import type { GameModule } from '../types';
import { loadBuyIns } from './api';
import { PokerPanel } from './PokerPanel';
import { summarizePoker } from './summary';

export const pokerCashGame: GameModule = {
  key: 'poker_cash',
  label: 'Poker',
  isSideGame: false,
  load: loadBuyIns,
  realtimeTables: ['buy_ins'],
  Panel: PokerPanel,
  preview: ({ players, gameData }) => {
    const summary = summarizePoker(players, (gameData.poker_cash as BuyIn[] | undefined) ?? []);
    return Object.fromEntries(summary.lines.map((l) => [l.player.id, l.result]));
  },
  detailLine: (detail, currency) => {
    const out = detail.cashOutCents === null || detail.cashOutCents === undefined ? '–' : formatMoney(detail.cashOutCents, currency);
    return `In ${formatMoney(detail.buyInCents ?? 0, currency)} · out ${out}`;
  },
  // buyInCount arrived with ..._recap_buy_in_count.sql; older servers leave it out, so a
  // buy-in total with no count is taken as one buy-in.
  recapStake: (detail) => ({
    inCents: detail.buyInCents ?? 0,
    entries: detail.buyInCount ?? (detail.buyInCents ? 1 : 0),
  }),
  sessionDetails: ({ players, gameData }) => {
    const summary = summarizePoker(players, (gameData.poker_cash as BuyIn[] | undefined) ?? []);
    return Object.fromEntries(
      summary.lines.map((l) => [l.player.id, { buyInCents: l.buyInTotal, buyInCount: l.buyIns.length, cashOutCents: l.cashOut }]),
    );
  },
};
