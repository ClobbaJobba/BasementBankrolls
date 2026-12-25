import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import type { FeedPost } from '../../../api/feed';
import { GameRow } from '../GameRow';

jest.mock('../../../lib/supabase', () => ({ supabase: {} }));

const post = (p: Partial<FeedPost> = {}): FeedPost => ({
  kind: 'group',
  sessionId: 's1',
  name: 'Big Friday',
  fallbackName: 'Friday',
  groupName: 'Friday crew',
  currency: 'USD',
  startedAt: '2026-12-04T20:00:00',
  endedAt: '2026-12-04T23:00:00',
  playerCount: 2,
  players: [
    { userId: 'bob', name: 'Bob', username: 'bob', results: { poker_cash: -7250 }, details: {}, log: null, photos: [] },
    { userId: 'me', name: 'Me', username: 'me', results: { poker_cash: 7250 }, details: { poker_cash: { buyInCents: 4000, cashOutCents: 11250 } }, log: null, photos: [] },
  ],
  isPersonal: false,
  others: [],
  ...p,
});

test('a row shows your own result, and opens the post underneath', async () => {
  await render(
    <GameRow post={post()} userId="me" hosted first>
      <Text>The whole post</Text>
    </GameRow>,
  );
  expect(screen.getByText('In $40.00 · out $112.50 · Friday crew')).toBeTruthy();
  expect(screen.getByText('Hosted')).toBeTruthy();
  expect(screen.queryByText('The whole post')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Big Friday, Fri 4, +$72.50' }));
  expect(screen.getByText('The whole post')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: /Big Friday/ }));
  expect(screen.queryByText('The whole post')).toBeNull();
});

test('a game played outside your groups says so', async () => {
  await render(
    <GameRow post={post({ isPersonal: true, groupName: null })} userId="me" hosted={false} first>
      <Text>x</Text>
    </GameRow>,
  );
  expect(screen.getByText('Outside')).toBeTruthy();
  expect(screen.queryByText('Hosted')).toBeNull();
});

test("on a group's own page the group isn't named, and a night you missed says how many played", async () => {
  await render(
    <>
      <GameRow post={post()} userId="me" showGroup={false} hosted={false} first>
        <Text>x</Text>
      </GameRow>
      <GameRow post={post({ name: 'Missed it', playerCount: 6 })} userId="someone" showGroup={false} hosted={false} first={false}>
        <Text>x</Text>
      </GameRow>
    </>,
  );
  expect(screen.getByText('In $40.00 · out $112.50')).toBeTruthy();
  expect(screen.getByText('6 players')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Missed it, Fri 4' })).toBeTruthy();
});
