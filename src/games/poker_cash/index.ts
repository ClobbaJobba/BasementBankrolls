import type { BuyIn } from '../../api/types';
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
};
