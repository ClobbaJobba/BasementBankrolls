import { fireEvent, render, screen } from '@testing-library/react-native';

import { recapFromPost } from '../../recap/recap';
import { GroupNightPosts } from '../GroupNightPosts';

jest.mock('expo-router', () => ({ router: { push: jest.fn() }, useFocusEffect: () => undefined }));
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

test('a night shows its top results, then everyone, without the hidden numbers', async () => {
  mockFeed.mockResolvedValue([night('s1')]);
  await render(<GroupNightPosts groupId="g1" limit={3} />);
  expect(await screen.findByText('Quad nines on the river')).toBeTruthy();
  expect(mockFeed).toHaveBeenCalledWith({ view: 'sessions', filters: { groupIds: ['g1'] }, limit: 4 });
  expect(screen.getByText('+$92.00')).toBeTruthy();
  expect(screen.queryByText('@mo_money')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'See all 4 players' }));
  expect(screen.getByText('@mo_money')).toBeTruthy();
  expect(screen.getAllByText('Stats private')).toHaveLength(1);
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
