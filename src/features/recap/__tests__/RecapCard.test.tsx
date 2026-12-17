import { render, screen } from '@testing-library/react-native';

import { colors } from '../../../ui/theme';
import { RecapLayout } from '../RecapCard';
import type { Recap } from '../recap';


const recap: Recap = {
  playerCount: 6,
  potCents: 20000,
  winners: [
    { name: 'Bob', resultCents: 3000 },
    { name: 'Amy', resultCents: 2000 },
  ],
  losers: [{ name: 'Eve', resultCents: -4000 }],
  swing: { name: 'Bob', inCents: 8000, entries: 4, resultCents: 3000 },
  even: false,
};
const header = { title: 'Big Friday', subtitle: 'Friday · Dec 13 · 4h 10m' };

test('the card shows the session, the pot, winners in green, the biggest loser in red and the swing', async () => {
  await render(<RecapLayout recap={recap} header={header} currency="USD" width={360} height={360} />);
  expect(screen.getByText('Big Friday')).toBeTruthy();
  expect(screen.getByText('Friday · Dec 13 · 4h 10m · 6 players')).toBeTruthy();
  expect(screen.getByText('$200.00')).toBeTruthy();
  expect(screen.getByText('WINNERS')).toBeTruthy();
  expect(screen.getByText('+$30.00')).toHaveStyle({ color: colors.win });
  expect(screen.getByText('DONATED MOST')).toBeTruthy();
  expect(screen.getByText('-$40.00')).toHaveStyle({ color: colors.loss });
  expect(screen.getByText('Bob: down $80.00 after 4 buy-ins, finished +$30.00')).toBeTruthy();
});

test('an even night says so', async () => {
  await render(
    <RecapLayout recap={{ ...recap, winners: [], losers: [], swing: null, even: true }} header={header} currency="USD" width={360} height={360} />,
  );
  expect(screen.getByText('Even night: nobody won or lost.')).toBeTruthy();
  expect(screen.queryByText('WINNERS')).toBeNull();
});

test('players tied for last share one line', async () => {
  await render(
    <RecapLayout
      recap={{ ...recap, losers: [{ name: 'Eve', resultCents: -4000 }, { name: 'Finn', resultCents: -4000 }] }}
      header={header}
      currency="USD"
      width={360}
      height={360}
    />,
  );
  expect(screen.getByText('Eve')).toBeTruthy();
  expect(screen.getByText('Finn')).toBeTruthy();
});

test("each featured player's comment sits under their name, and the swing's only once", async () => {
  await render(
    <RecapLayout
      recap={{
        ...recap,
        winners: [{ name: 'Bob', resultCents: 3000, log: 'Rivered a flush' }, { name: 'Amy', resultCents: 2000 }],
        losers: [{ name: 'Eve', resultCents: -4000, log: 'Card dead all night' }],
        swing: { name: 'Bob', inCents: 8000, entries: 4, resultCents: 3000, log: 'Rivered a flush' },
      }}
      header={header}
      currency="USD"
      width={360}
      height={360}
    />,
  );
  expect(screen.getAllByText('“Rivered a flush”')).toHaveLength(1);
  expect(screen.getByText('“Card dead all night”')).toBeTruthy();
});

test('the swing shows its comment when that player is not listed above', async () => {
  await render(
    <RecapLayout
      recap={{ ...recap, swing: { name: 'Dan', inCents: 6000, entries: 3, resultCents: -1000, log: 'Almost came back' } }}
      header={header}
      currency="USD"
      width={360}
      height={360}
    />,
  );
  expect(screen.getByText('“Almost came back”')).toBeTruthy();
});
