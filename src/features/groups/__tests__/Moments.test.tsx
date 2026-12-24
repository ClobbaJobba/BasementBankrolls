import { fireEvent, render, screen } from '@testing-library/react-native';

import type { ComebackMoment, GroupMoment, HotMoment, RivalryMoment } from '../../../api/groupPage';
import { Moments } from '../Moments';
import { comebackText, hotText, rivalryText } from '../momentText';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));

const at = (m: number, d: number, y = 2027) => new Date(y, m - 1, d, 20).toISOString();
const now = new Date(2027, 1, 13);
const player = (name: string) => ({ userId: name, name, username: name.toLowerCase(), avatar: null });
const rivalry = (winners: (string | null)[]): RivalryMoment => ({
  kind: 'rivalry',
  inSpan: true,
  nights: winners.length,
  lastAt: at(2, 11),
  a: { ...player('Ryan'), wins: winners.filter((w) => w === 'Ryan').length },
  b: { ...player('Manav'), wins: winners.filter((w) => w === 'Manav').length },
  results: winners.map((winner, i) => ({ at: i === winners.length - 1 ? at(2, 11) : at(1, 7 + i), winner })),
});
const comeback: ComebackMoment = { kind: 'comeback', inSpan: true, player: player('Jess'), lowCents: -6200, lowAt: at(1, 14), nowCents: 9650, place: 2, nightsSince: 4, line: [-4000, -6200, 1000, 500, 6500, 9650] };
const hot: HotMoment = {
  kind: 'hot',
  inSpan: false,
  player: player('Ryan'),
  wins: 4,
  wonCents: 19200,
  nights: [-2000, 2600, 3000, 4400, 9200].map((cents, i) => ({ at: i === 4 ? at(2, 11) : at(1, 7 * (i + 1)), cents })),
};

test('each card says what happened', () => {
  expect(rivalryText(rivalry(['Ryan', 'Ryan', 'Manav', 'Ryan', 'Ryan', 'Ryan']), now)).toBe("Ryan finished ahead on 5 of their 6 nights. Manav's one win was in January.");
  expect(rivalryText(rivalry(['Ryan', 'Ryan', 'Ryan']), now)).toBe('Ryan finished ahead on all 3 nights they shared. Ryan took the last one in February.');
  expect(rivalryText(rivalry(['Ryan', 'Manav', null]), now)).toBe('Ryan and Manav are level after 3 nights. They tied the last one in February.');
  expect(comebackText(comeback, 'USD', now)).toBe('Down $62.00 in January. Now up $96.50 and 2nd in the season.');
  expect(comebackText({ ...comeback, place: null, lowAt: at(11, 3, 2026) }, 'USD', now)).toBe('Down $62.00 in November 2026. Now up $96.50.');
  expect(hotText(hot, 'USD', now)).toBe('Finished up 4 nights running, with $92.00 on Thursday.');
  expect(hotText(hot, 'USD', new Date(2027, 2, 1))).toBe('Finished up 4 nights running, with $92.00 on Feb 11.');
});

const layout = (width: number) => ({ nativeEvent: { layout: { width, height: 200, x: 0, y: 0 } } });

test('the cards swipe in order, with the next one peeking in and a dot for each', async () => {
  const { root } = await render(<Moments moments={[rivalry(['Ryan', 'Manav', 'Ryan']), comeback, hot]} currency="USD" />);
  await fireEvent(root!, 'layout', layout(360));
  expect(screen.getAllByRole('header').map((h) => h.props.children)).toEqual(['Recent rivalry', 'Comeback season', 'Running hot']);
  expect(screen.getByText('+$158.50')).toBeTruthy();
  expect(screen.getByText('4 in a row')).toBeTruthy();
  expect(screen.getByLabelText('Moment 1 of 3')).toBeTruthy();
  const strip = screen.getByLabelText('Moments');
  const step = strip.props.snapToInterval as number;
  expect(step).toBeLessThan(360);
  const scrollTo = (x: number) => fireEvent.scroll(strip, { nativeEvent: { contentOffset: { x, y: 0 }, contentSize: { width: step * 3 + 22, height: 200 }, layoutMeasurement: { width: 392, height: 200 } } });
  await scrollTo(step);
  expect(screen.getByLabelText('Moment 2 of 3')).toBeTruthy();
  await scrollTo(step * 3 + 22 - 392);
  expect(screen.getByLabelText('Moment 3 of 3')).toBeTruthy();
});

test('one card has no dots, none shows nothing, and a kind from a newer version is skipped', async () => {
  const { rerender } = await render(<Moments moments={[hot, { kind: 'new' } as unknown as GroupMoment]} currency="USD" />);
  expect(screen.getAllByRole('header')).toHaveLength(1);
  expect(screen.queryByLabelText(/^Moment \d/)).toBeNull();
  await rerender(<Moments moments={[]} currency="USD" />);
  expect(screen.queryByRole('header')).toBeNull();
});
