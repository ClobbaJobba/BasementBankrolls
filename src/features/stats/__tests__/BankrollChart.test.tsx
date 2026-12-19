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
const me = line('me', 'You', [[0, 0, false], [2, 2500, true], [8, 1500, true], [10, 1500, false]]);
const bob = line('bob', 'Bob', [[0, 0, false], [8, -1500, true], [10, -1500, false]]);
const amy = line('amy', 'Amy', [[0, 0, false], [5, 4000, true], [10, 4000, false]]);

// 300 wide over 10 days; the sparkline starts 5 points in (8 for the big one).
async function touch(id: string, x: number, width = 300) {
  const strip = screen.getByTestId(`spark-touch-${id}`);
  await fireEvent(strip, 'responderGrant', { nativeEvent: { locationX: x } });
  return width;
}

test('just you: your net, best and worst nights, and the first and last day', async () => {
  await render(<BankrollChart lines={[me]} currency="USD" start={start} end={start + 10 * day} width={300} />);
  expect(screen.getByText('+$15.00')).toBeTruthy();
  expect(screen.getByText('+$25.00')).toBeTruthy(); // best night
  expect(screen.getByText('-$10.00')).toBeTruthy(); // worst night
  expect(screen.getByText('Dec 1')).toBeTruthy();
  expect(screen.getByText('Dec 11')).toBeTruthy();
  // Ten days is too short for "past 30 days".
  expect(screen.queryByText(/past 30 days/)).toBeNull();
});

test('just you: touching locks onto the nearest session and shows your total then', async () => {
  await render(<BankrollChart lines={[me]} currency="USD" start={start} end={start + 10 * day} width={300} />);
  // x 8 + 2.6 days of 284 is about 82: no session there, it snaps to day 2.
  await touch('me', 82);
  expect(screen.getByText('Dec 3, 2026')).toBeTruthy();
  expect(screen.getAllByText('+$25.00')).toHaveLength(3); // the big number, that night, and the best tile
  expect(screen.getByText(/that night/)).toBeTruthy();
  await fireEvent(screen.getByTestId('spark-touch-me'), 'responderRelease');
  expect(screen.queryByText('Dec 3, 2026')).toBeNull();
  expect(screen.getByText('+$15.00')).toBeTruthy();
});

test('a longer time frame says how the last 30 days went', async () => {
  const long = line('me', 'You', [[0, 0, false], [5, 5000, true], [50, 3000, true], [60, 3000, false]]);
  await render(<BankrollChart lines={[long]} currency="USD" start={start} end={start + 60 * day} width={300} />);
  expect(screen.getByText('-$20.00 past 30 days')).toBeTruthy();
});

test('comparing: one row each, highest total first, with their place', async () => {
  await render(<BankrollChart lines={[me, bob, amy]} currency="USD" start={start} end={start + 10 * day} width={360} />);
  expect(screen.getAllByText(/^(You|Bob|Amy)$/).map((t) => t.props.children)).toEqual(['Amy', 'You', 'Bob']);
  expect(screen.getAllByText(/^(1st|2nd|3rd)$/).map((t) => t.props.children)).toEqual(['1st', '2nd', '3rd']);
  expect(screen.getByLabelText('Bankroll graph. You: +$15.00. Bob: -$15.00. Amy: +$40.00')).toBeTruthy();
});

test('comparing: touching one row moves every row to that session', async () => {
  await render(<BankrollChart lines={[me, bob, amy]} currency="USD" start={start} end={start + 10 * day} width={360} />);
  // The sparkline column is 360 - 84 - 104 - 16 = 156 wide; x 5 + 0.85 * 146 is about day 8.5.
  await touch('bob', 129);
  expect(screen.getByText('Dec 9, 2026')).toBeTruthy();
  // You and Bob played that night; Amy didn't, and shows her total then.
  expect(screen.getAllByText(/that night/)).toHaveLength(2);
  expect(screen.getByText('didn’t play')).toBeTruthy();
  expect(screen.getByText('-$10.00')).toBeTruthy(); // your night
  expect(screen.getAllByText('-$15.00')).toHaveLength(2); // Bob's total, and his night
});
