import { groupTabs, reminderFor, tabPayments } from '../tabs';
import { testDebt } from '../testDebt';

const waiting = (batch: string, cents: number) => ({ batch, cents, method: 'cash' as const, confirmed: false, at: '2026-12-20T00:00:00Z' });

test('nights add up to one tab per person and group', () => {
  const tabs = groupTabs([
    testDebt({ id: 'd2', endedAt: '2026-12-17T05:00:00Z', leftCents: 1000, kind: 'settle' }),
    testDebt(),
    testDebt({ id: 'd3', groupId: 'g2' }),
    testDebt({ id: 'd4', debtorKey: 'jo', debtorName: 'Jo', leftCents: 0 }),
  ]);
  expect(tabs.map((t) => [t.debtorName, t.groupId, t.leftCents])).toEqual([['Carol', 'g1', 5000], ['Carol', 'g2', 4000], ['Jo', 'g1', 0]]);
  expect(tabs[0]).toMatchObject({ bankLeftCents: 4000, since: '2026-12-10T05:00:00Z', debtId: 'd1' });
});

test('a payment over two nights reads as one', () => {
  const [tab] = groupTabs([testDebt({ payments: [waiting('b', 4000)] }), testDebt({ id: 'd2', payments: [waiting('b', 500)] })]);
  expect(tabPayments(tab)).toEqual([{ ...waiting('b', 4500) }]);
  expect(tab.pendingCents).toBe(4500);
});

test('whoever owes is reminded after a day, after three, and when asked', () => {
  const at = (iso: string, over = {}) => reminderFor(groupTabs([testDebt({ mine: true, canClose: false, ...over })])[0], new Date(iso));
  expect(at('2026-12-10T20:00:00Z')).toBeNull();
  expect(at('2026-12-11T20:00:00Z')).toMatch(/^Unpaid since Dec/);
  expect(at('2026-12-14T20:00:00Z')).toBe('Unpaid for 4 days');
  expect(at('2026-12-14T20:00:00Z', { remindedAt: '2026-12-14T09:00:00Z' })).toBe('Sam sent a reminder');
  expect(at('2026-12-14T20:00:00Z', { payments: [waiting('b', 4000)] })).toBeNull();
  expect(at('2026-12-14T20:00:00Z', { mine: false })).toBeNull();
});
