import { render, screen } from '@testing-library/react-native';

import { colors } from '../../../ui/theme';
import { FeedPost } from '../FeedPost';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));

const player = (name: string, username: string, result: number, log: string | null, photos: string[] = []) => ({
  userId: username,
  name,
  username,
  results: { poker_cash: result },
  details: { poker_cash: { buyInCents: 2000, cashOutCents: 2000 + result } },
  log,
  photos: photos.map((p) => ({ id: p, path: p })),
});

test('a group post shows the preset name, everyone winners first, and their logs', async () => {
  await render(
    <FeedPost
      post={{
        kind: 'group', sessionId: 's1', name: null, fallbackName: 'Friday 10/20', groupName: 'Friday', currency: 'USD',
        startedAt: '2026-12-13T20:00:00', endedAt: '2026-12-14T01:00:00', playerCount: 2,
        players: [player('Bob', 'bob', -1000, 'Card dead'), player('Alice', 'alice', 1000, 'Ran hot', ['s1/a/1.jpg'])],
      }}
      urls={{ 's1/a/1.jpg': 'https://x/1.jpg' }}
      myUserId="bob"
      onChange={jest.fn()}
    />,
  );
  expect(screen.getByText('Friday 10/20')).toBeTruthy();
  const names = screen.getAllByText(/^\w+ @(alice|bob)$/).map((n) => n.props.children);
  expect(names).toEqual(['Alice @alice', 'Bob @bob']);
  expect(screen.getByText('Card dead')).toBeTruthy();
  expect(screen.getByLabelText('Photo from @alice')).toBeTruthy();
  expect(screen.getByText('In $20.00 · out $30.00')).toBeTruthy();
  expect(screen.getByText('+$10.00')).toHaveStyle({ color: colors.win });
  expect(screen.getByText('-$10.00')).toHaveStyle({ color: colors.loss });
  expect(screen.getByText(/ – /)).toBeTruthy(); // when it started and ended
});
