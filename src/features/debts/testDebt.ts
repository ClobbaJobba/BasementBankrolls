import type { Debt } from '../../api/debts';

/** A $40 bank debt from Carol to Sam, for tests. */
export function testDebt(over: Partial<Debt> = {}): Debt {
  return {
    id: 'd1',
    groupId: 'g1',
    groupName: 'Friday crew',
    currency: 'USD',
    sessionId: 's1',
    sessionTitle: 'Friday 1/2',
    endedAt: '2026-12-10T05:00:00Z',
    kind: 'bank',
    debtorKey: 'carol',
    debtorUser: 'carol',
    debtorGuest: null,
    debtorName: 'Carol',
    creditorKey: 'sam',
    creditorUser: 'sam',
    creditorName: 'Sam',
    amountCents: 4000,
    leftCents: 4000,
    remindedAt: null,
    mine: false,
    canClose: true,
    payments: [],
    ...over,
  };
}
