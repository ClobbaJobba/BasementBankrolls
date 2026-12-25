import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { GroupNights } from '../GroupNights';

jest.mock('expo-router', () => ({
  router: { push: jest.fn() },
  useFocusEffect: (run: () => void) => jest.requireActual('react').useEffect(run, [run]),
}));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../lib/auth', () => ({ useAuth: () => ({ profile: { id: 'me' } }) }));
jest.mock('../../../api/photos', () => ({ signPhotoUrls: () => Promise.resolve({}) }));
jest.mock('../../../api/sessions', () => ({ sessionsIHosted: () => Promise.resolve(['s1']) }));
const mockFeed = jest.fn();
jest.mock('../../../api/feed', () => ({ getFeed: (o: unknown) => mockFeed(o), togglePostLike: jest.fn() }));

const player = (userId: string, cents: number) => ({ userId, name: userId, username: userId, results: { poker_cash: cents }, details: {}, log: null, photos: [] });
const night = (id: string, name: string, at: string, players = [player('me', 2500), player('sam', -2500)]) => ({
  key: `group:${id}:`,
  kind: 'group',
  sessionId: id,
  name,
  fallbackName: 'House',
  groupName: 'House',
  currency: 'USD',
  startedAt: at,
  endedAt: at,
  sortAt: at,
  playerCount: players.length,
  isPersonal: false,
  others: [],
  players,
});

test("a group's nights are listed like You > Sessions: by month, with your result, opening in place", async () => {
  mockFeed.mockResolvedValue([night('s1', 'Big Friday', '2026-12-04T20:00:00'), night('s2', 'Without me', '2026-11-06T20:00:00', [player('sam', 100), player('mo', -100)])]);
  await render(<GroupNights groupId="g1" upcoming={<Text>Next Friday</Text>} />);
  expect(await screen.findByText('December 2026')).toBeTruthy();
  expect(mockFeed).toHaveBeenLastCalledWith(expect.objectContaining({ view: 'sessions', userId: undefined, filters: { groupIds: ['g1'] } }));
  expect(screen.getByText('+$25.00 · 1 game')).toBeTruthy();
  expect(screen.getByText('Hosted')).toBeTruthy();
  expect(screen.getByText('2 players')).toBeTruthy();
  expect(screen.getByText('Next Friday')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Groups' })).toBeNull();
  expect(screen.queryByText('Session recap')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Big Friday, Fri 4, +$25.00' }));
  expect(screen.getByText('Session recap')).toBeTruthy();
});

test('searching stays in the group and hides what is coming up', async () => {
  jest.useFakeTimers();
  mockFeed.mockResolvedValue([]);
  await render(<GroupNights groupId="g1" upcoming={<Text>Next Friday</Text>} empty={{ emoji: '🎲', title: 'Nothing yet', text: 'Play one.' }} />);
  expect(await screen.findByText('Nothing yet')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText("Search this group's nights"), 'river');
  await act(async () => void jest.advanceTimersByTime(500));
  expect(await screen.findByText('No nights match.')).toBeTruthy();
  expect(mockFeed).toHaveBeenLastCalledWith(expect.objectContaining({ filters: { query: 'river', groupIds: ['g1'] } }));
  expect(screen.queryByText('Next Friday')).toBeNull();
  jest.useRealTimers();
});
