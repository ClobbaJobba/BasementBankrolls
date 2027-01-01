import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import { colors } from '../../../ui/theme';
import { FeedPost } from '../FeedPost';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
const mockToggle = jest.fn();
jest.mock('../../../api/feed', () => ({ togglePostLike: (...a: unknown[]) => mockToggle(...a) }));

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
        startedAt: '2026-12-13T20:00:00', endedAt: '2026-12-14T01:00:00', playerCount: 2, isPersonal: false, others: [],
        players: [player('Bob', 'bob', -1000, 'Card dead'), player('Alice', 'alice', 1000, 'Ran hot', ['s1/a/1.jpg'])],
      }}
      urls={{ 's1/a/1.jpg': 'https://x/1.jpg' }}
      myUserId="bob"
      onChange={jest.fn()}
    />,
  );
  // The times sit on the same line as the name, in the smaller grey text.
  expect(screen.getByText(/^Friday 10\/20/)).toBeTruthy();
  expect(screen.getByText(/^Dec 13, 8:00/)).toHaveStyle({ color: colors.muted });
  // Winners first; each name is tagged (opens their profile) with their @username beside it.
  const names = screen.getAllByText(/^(Alice|Bob)$/).map((n) => n.props.children);
  expect(names).toEqual(['Alice', 'Bob']);
  expect(screen.getByLabelText("Open Alice's profile")).toBeTruthy();
  expect(screen.getByText(/@alice/)).toBeTruthy();
  expect(screen.getByText('Card dead')).toBeTruthy();
  // Recap photos carry no player's tag: the group is the poster.
  expect(screen.getByLabelText('Photo')).toBeTruthy();
  expect(screen.getByText('In $20.00 · out $30.00')).toBeTruthy();
  expect(screen.getByText('+$10.00')).toHaveStyle({ color: colors.win });
  expect(screen.getByText('-$10.00')).toHaveStyle({ color: colors.loss });
  expect(screen.getByText(/ – /)).toBeTruthy(); // when it started and ended
  // The recap isn't a photo slide any more: it's sent from the share icon in the top right.
  expect(screen.queryByTestId('recap-card')).toBeNull();
  expect(screen.getByLabelText('Share recap')).toBeTruthy();
});

test('a personal log has no recap to share', async () => {
  await render(
    <FeedPost
      post={{
        kind: 'person', sessionId: 's2', name: 'Casino', fallbackName: 'Personal', groupName: null, currency: 'USD',
        startedAt: '2026-12-13T20:00:00', endedAt: '2026-12-14T01:00:00', playerCount: 1, isPersonal: true, others: [],
        players: [player('Alice', 'alice', 1000, null)],
      }}
      urls={{}}
      myUserId="alice"
      onChange={jest.fn()}
    />,
  );
  expect(screen.queryByLabelText('Share recap')).toBeNull();
});

test('a person post reads like a social post: name, title, caption, numbers, everyone else', async () => {
  await render(
    <FeedPost
      post={{
        key: 'person:s3:alice', kind: 'person', sessionId: null, name: 'Big Friday', fallbackName: 'Friday', groupName: 'Friday', currency: 'USD',
        startedAt: '2026-12-13T20:00:00', endedAt: '2026-12-13T22:00:00', playerCount: 3, isPersonal: false, likes: 3, liked: false, comments: 2,
        players: [{ ...player('Alice', 'alice', 1000, 'Happy thanksgiving'), title: 'My friends are home' }],
        others: [
          { name: 'Unknown Player 1', results: { poker_cash: -1000 }, details: { poker_cash: { buyInCents: 2000, cashOutCents: 1000 } } },
          { name: 'Bob', userId: 'bob-id', username: 'bob', results: { poker_cash: 0 }, details: { poker_cash: { buyInCents: 2000, cashOutCents: 2000 } } },
        ],
      }}
      urls={{}}
      myUserId="me"
      onChange={jest.fn()}
    />,
  );
  expect(screen.getByText('alice')).toBeTruthy();
  expect(screen.getByText(/^Dec 13(, 2026)? · Friday$/)).toBeTruthy();
  expect(screen.getByText('My friends are home')).toBeTruthy();
  expect(screen.getByText('Big Friday')).toBeTruthy(); // the session's own name, under the title
  expect(screen.getByText('Happy thanksgiving')).toBeTruthy();
  expect(screen.getByText('Buy in')).toBeTruthy();
  expect(screen.getByText('$30.00')).toHaveStyle({ color: colors.win }); // the cash-out, green for a win
  expect(screen.getByText('2h 0m')).toBeTruthy();
  expect(screen.getByText('At the table · 3 players')).toBeTruthy();
  expect(screen.getByText('Unknown Player 1')).toBeTruthy();
  expect(screen.getByText('In $20.00 · out $10.00')).toBeTruthy(); // everyone's numbers show
  expect(screen.getByText('-$10.00')).toHaveStyle({ color: colors.loss });
  // People you can name are tagged: their name opens their profile.
  expect(screen.getByLabelText("Open Bob's profile")).toBeTruthy();
  expect(screen.queryByLabelText("Open Unknown Player 1's profile")).toBeNull();
  expect(screen.getByLabelText('Like, 3 likes')).toBeTruthy();
  expect(screen.getByLabelText('2 comments')).toBeTruthy();
  expect(screen.queryByText('Session recap')).toBeNull();
});

test('a group post is tagged as a session recap with the pot and players', async () => {
  await render(
    <FeedPost
      post={{
        key: 'group:s1:', kind: 'group', sessionId: 's1', name: 'Big Friday', fallbackName: 'Friday', groupName: 'Friday', currency: 'USD',
        startedAt: '2026-12-13T20:00:00', endedAt: '2026-12-14T01:00:00', playerCount: 2, isPersonal: false, others: [],
        players: [player('Bob', 'bob', -1000, null), { ...player('Alice', 'alice', 1000, null), title: 'Heater' }],
      }}
      urls={{}}
      myUserId="bob"
      onChange={jest.fn()}
    />,
  );
  expect(screen.getByText('Session recap')).toBeTruthy();
  expect(screen.getByText('Pot')).toBeTruthy();
  expect(screen.getByText('$40.00')).toBeTruthy();
  expect(screen.getByText('Heater')).toBeTruthy(); // a player's own title shows under their name
});

test('liking a post fills the heart straight away and keeps the server count', async () => {
  mockToggle.mockResolvedValue({ liked: true, likes: 5 });
  await render(
    <FeedPost
      post={{
        key: 'group:s1:', kind: 'group', sessionId: 's1', name: null, fallbackName: 'Friday', groupName: 'Friday', currency: 'USD',
        startedAt: '2026-12-13T20:00:00', endedAt: '2026-12-14T01:00:00', playerCount: 1, isPersonal: false, others: [], likes: 4, liked: false,
        players: [player('Alice', 'alice', 0, null)],
      }}
      urls={{}}
      myUserId="bob"
      onChange={jest.fn()}
    />,
  );
  await fireEvent.press(screen.getByLabelText('Like, 4 likes'));
  expect(mockToggle).toHaveBeenCalledWith('group:s1:');
  expect(await screen.findByLabelText('Unlike, 5 likes')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('0 comments'));
  expect(router.push).toHaveBeenCalledWith({ pathname: '/comments', params: { key: 'group:s1:' } });
});

test('the group name opens the group; the rest of a recap, players included, opens the session', async () => {
  (router.push as jest.Mock).mockClear();
  await render(
    <FeedPost
      post={{
        key: 'group:s1:', kind: 'group', sessionId: 's1', groupId: 'g1', name: null, fallbackName: 'Friday', groupName: 'Friday', currency: 'USD',
        startedAt: '2026-12-13T20:00:00', endedAt: '2026-12-14T01:00:00', playerCount: 4, isPersonal: false, others: [],
        players: [player('Alice', 'alice', 1000, null), player('Bob', 'bob', -500, null), player('Cara', 'cara', 0, null), player('Dan', 'dan', -500, null)],
      }}
      urls={{}}
      myUserId="me"
      onChange={jest.fn()}
    />,
  );
  await fireEvent.press(screen.getByLabelText('Open group Friday'));
  expect(router.push).toHaveBeenLastCalledWith('/group/g1');
  expect(screen.getByText('Scroll for 1 more')).toBeTruthy();
  await fireEvent.press(screen.getAllByText('In $20.00 · out $15.00')[0]); // a player's row, not their name
  expect(router.push).toHaveBeenLastCalledWith('/session/s1');
});

test('on Logs, session entries and personal logs are tagged apart', async () => {
  const base = {
    kind: 'person' as const, name: 'Night', fallbackName: 'Friday', currency: 'USD', startedAt: '2026-12-13T20:00:00',
    endedAt: '2026-12-13T22:00:00', playerCount: 1, others: [], players: [player('Alice', 'alice', 1000, null)],
  };
  const { rerender } = await render(
    <FeedPost post={{ ...base, sessionId: 's1', groupName: 'Friday', isPersonal: false }} urls={{}} myUserId="alice" onChange={jest.fn()} tagKind />,
  );
  expect(screen.getByText('Session')).toBeTruthy();
  await rerender(<FeedPost post={{ ...base, sessionId: 's2', groupName: null, isPersonal: true }} urls={{}} myUserId="alice" onChange={jest.fn()} tagKind />);
  expect(screen.getByText('Personal log')).toBeTruthy();
  expect(screen.queryByText('Session')).toBeNull();
});
