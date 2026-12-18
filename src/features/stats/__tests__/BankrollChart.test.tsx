import { fireEvent, render, screen } from '@testing-library/react-native';

import { BankrollChart } from '../BankrollChart';
import type { GraphLine } from '../bankrollGraph';

const day = 24 * 3600 * 1000;
const start = Date.UTC(2026, 11, 1, 12);
const line = (id: string, name: string, points: [number, number, boolean][]): GraphLine => ({
  id, name, isMe: id === 'me', color: '#E3B341',
  points: points.map(([d, cents, session]) => ({ t: start + d * day, cents, session })),
  totalCents: points[points.length - 1][1], sessions: points.filter((p) => p[2]).length,
});
const lines = [
  line('me', 'You', [[0, 0, false], [2, 2500, true], [8, 1500, true], [10, 1500, false]]),
  line('bob', 'Bob', [[0, 0, false], [8, -1500, true], [10, -1500, false]]),
];

async function touchAt(x: number) {
  const chart = screen.getByLabelText(/^Bankroll graph/);
  await fireEvent(chart, 'layout', { nativeEvent: { layout: { width: 364, height: 220 } } });
  await fireEvent(chart, 'responderGrant', { nativeEvent: { locationX: x } });
}

test('touching the graph locks onto the nearest logged session, not just any day', async () => {
  await render(<BankrollChart lines={lines} currency="USD" start={start} end={start + 10 * day} width={364} />);
  // Plot runs x 52 to 352 over 10 days: x 112 is day 2 (a session), x 130 is day 2.6 (no session).
  await touchAt(130);
  expect(screen.getByText('Dec 3, 2026')).toBeTruthy();
  expect(screen.getAllByText('+$25.00')).toHaveLength(2); // your total then, and that session
  // Only you played that day, so only you get "this session".
  expect(screen.getAllByText(/this session/)).toHaveLength(1);
});

test('a session several people played shows what each won or lost in it', async () => {
  await render(<BankrollChart lines={lines} currency="USD" start={start} end={start + 10 * day} width={364} />);
  await touchAt(330); // day 9.3: snaps back to day 8
  expect(screen.getByText('Dec 9, 2026')).toBeTruthy();
  expect(screen.getAllByText(/this session/)).toHaveLength(2);
  expect(screen.getByText('-$10.00')).toBeTruthy(); // your session
  expect(screen.getAllByText('-$15.00')).toHaveLength(2); // Bob's total, and his session
});
