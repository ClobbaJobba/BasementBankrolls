import { fireEvent, render, screen } from '@testing-library/react-native';

import { inOrder } from '../../feed/places';
import { recapFromPost } from '../../recap/recap';
import { GroupNightPosts } from '../GroupNightPosts';

jest.mock('expo-router', () => ({ router: { push: jest.fn() }, useFocusEffect: () => undefined }));
jest.mock('../../../lib/auth', () => ({ useAuth: () => ({ profile: { id: 'me' } }) }));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../api/photos', () => ({ signPhotoUrls: () => Promise.resolve({}) }));
const mockFeed = jest.fn();
jest.mock('../../../api/feed', () => ({ getFeed: (...a: unknown[]) => mockFeed(...a), togglePostLike: jest.fn() }));

const player = (name: string, cents: number, extra = {}) => ({ userId: name, name, username: name, results: { poker_cash: cents }, details: {}, log: null, photos: [], ...extra });
const night = (id: string) => ({
  key: `group:${id}:`,
  kind: 'group' as const,
  sessionId: null,
  name: 'Quad nines on the river',
  fallbackName: 'House',
  groupName: 'House',
  currency: 'USD',
  startedAt: '2027-02-12T03:00:00Z',
  endedAt: '2027-02-12T07:10:00Z',
  playerCount: 4,
  isPersonal: false,
  others: [],
  players: [
    player('@mo_money', 0, { results: {}, statsHidden: 'private' as const }),
    player('Dev', 0, { results: {}, statsHidden: 'top' as const }),
    player('Jess', 3150),
    player('Ryan', 9200),
  ],
});

test('a night is the same recap post as on the feed, without the hidden numbers', async () => {
  mockFeed.mockResolvedValue([night('s1')]);
  await render(<GroupNightPosts groupId="g1" limit={3} onMore={jest.fn()} />);
  expect(await screen.findByText('Quad nines on the river')).toBeTruthy();
  expect(mockFeed).toHaveBeenCalledWith({ view: 'sessions', filters: { groupIds: ['g1'] }, limit: 4 });
  expect(screen.getByText('+$92.00')).toBeTruthy();
  expect(screen.getByText('Session recap')).toBeTruthy();
  expect(screen.getByRole('link', { name: "Open @mo_money's profile" })).toBeTruthy();
  expect(screen.getAllByText('Private')).toHaveLength(1);
  expect(screen.queryByText('$0.00')).toBeNull();
});

test('more nights than fit get a button for the rest', async () => {
  mockFeed.mockResolvedValue(['1', '2', '3', '4'].map(night));
  const onMore = jest.fn();
  await render(<GroupNightPosts groupId="g1" limit={3} onMore={onMore} />);
  expect(await screen.findAllByText('Quad nines on the river')).toHaveLength(3);
  await fireEvent.press(screen.getByRole('button', { name: 'See all nights' }));
  expect(onMore).toHaveBeenCalled();
});

test('there is no recap card for a night with hidden numbers', () => {
  expect(recapFromPost(night('s1'))).toBeNull();
});

test('ranks only: everyone in place order, with just your own amount', async () => {
  const inside = { results: {}, statsHidden: 'inside' as const };
  mockFeed.mockResolvedValue([{ ...night('s1'), players: [player('Jess', 3150, { place: 2 }), player('Ryan', 0, { ...inside, place: 1 }), player('Dev', 0, { ...inside, place: 3 })] }]);
  await render(<GroupNightPosts groupId="g1" limit={3} onMore={jest.fn()} />);
  await screen.findByText('Session recap');
  expect(screen.getAllByRole('link', { name: /profile$/ }).map((t) => String(t.props.children))).toEqual(['Ryan', 'Jess', 'Dev']);
  for (const place of ['1', '2', '3']) expect(screen.getByText(place)).toBeTruthy();
  expect(screen.getAllByText(/\$/)).toHaveLength(1);
  expect(screen.queryByText('Private')).toBeNull();
});

test('own numbers only: you first, and no places', () => {
  const list = inOrder([player('Ryan', 0, { results: {}, statsHidden: 'inside' as const }), player('Jess', -100)]);
  expect(list.map((x) => [x.player.name, x.place])).toEqual([['Jess', null], ['Ryan', null]]);
});
