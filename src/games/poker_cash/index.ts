import { formatMoney, moneyTone } from '../../lib/money';
import type { GameModule } from '../types';
import { loadPoker } from './api';
import { isWaiting } from './bankChange';
import { pokerData } from './data';
import { PokerPanel } from './PokerPanel';
import { describePokerSettings, withoutCredit, type PokerSettings } from './settings';
import { pendingApprovals, summarizePoker } from './summary';

export const pokerCashGame: GameModule = {
  key: 'poker_cash',
  label: 'Poker',
  icon: '♠',
  isSideGame: false,
  describeSettings: (settings, currency) => describePokerSettings((settings ?? {}) as PokerSettings, currency),
  settingsForNext: (settings) => withoutCredit((settings ?? {}) as PokerSettings),
  load: loadPoker,
  realtimeTables: ['buy_ins', 'buy_in_payments', 'cash_out_payments', 'bank_changes', 'poker_edits'],
  Panel: PokerPanel,
  preview: ({ players, gameData }) => {
    const summary = summarizePoker(players, pokerData(gameData).buyIns);
    return Object.fromEntries(summary.lines.map((l) => [l.player.id, l.result]));
  },
  waitingOnHost: ({ session, players, gameData, myUserId }) =>
    pendingApprovals(summarizePoker(players, pokerData(gameData).buyIns), session.owner_id, myUserId, session.bank_id ?? session.owner_id).length,
  askedOfYou: ({ gameData, myUserId }) => {
    const { bankChange } = pokerData(gameData);
    return isWaiting(bankChange) && bankChange.toUser === myUserId ? `${bankChange.fromName} wants you to be the bank` : null;
  },
  detailLine: (detail, currency) => {
    const out = detail.cashOutCents === null || detail.cashOutCents === undefined ? '–' : formatMoney(detail.cashOutCents, currency);
    return `In ${formatMoney(detail.buyInCents ?? 0, currency)} · out ${out}`;
  },
  postStats: (detail, currency, resultCents) => {
    const count = detail.buyInCount ?? 0;
    const out = detail.cashOutCents;
    return [
      { label: count > 1 ? `Buy in (${count}x)` : 'Buy in', value: formatMoney(detail.buyInCents ?? 0, currency) },
      {
        label: 'Cash out',
        value: out === null || out === undefined ? '–' : formatMoney(out, currency),
        tone: out === null || out === undefined ? null : (moneyTone(resultCents) ?? null),
      },
    ];
  },
  // buyInCount arrived with ..._recap_buy_in_count.sql; older servers leave it out, so a
  // buy-in total with no count is taken as one buy-in.
  recapStake: (detail) => ({
    inCents: detail.buyInCents ?? 0,
    entries: detail.buyInCount ?? (detail.buyInCents ? 1 : 0),
  }),
  sessionDetails: ({ players, gameData }) => {
    const summary = summarizePoker(players, pokerData(gameData).buyIns);
    return Object.fromEntries(
      summary.lines.map((l) => [l.player.id, { buyInCents: l.buyInTotal, buyInCount: l.buyIns.length, cashOutCents: l.cashOut }]),
    );
  },
};
