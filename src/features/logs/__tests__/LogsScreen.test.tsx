import { fireEvent, render, screen } from '@testing-library/react-native';

import { LogsScreen, searchFilters } from '../LogsScreen';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (p: string) => mockPush(p) } }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../lib/auth', () => ({ useAuth: () => ({ profile: { id: 'me' } }) }));
jest.mock('../../../api/groups', () => ({ listMyGroups: () => Promise.resolve([]) }));
const mockFeedList = jest.fn((_props: unknown) => null);
jest.mock('../../feed/FeedList', () => ({ FeedList: (props: unknown) => mockFeedList(props) }));

test('shows your logs, New entry and Search existing', async () => {
  await render(<LogsScreen />);
  expect(screen.getByText('Your logs')).toBeTruthy();
  expect(mockFeedList).toHaveBeenCalledWith(expect.objectContaining({ view: 'people', userId: 'me', filters: {} }));
  await fireEvent.press(screen.getByRole('button', { name: 'New entry' }));
  expect(mockPush).toHaveBeenCalledWith('/log/new');
  await fireEvent.press(screen.getByRole('button', { name: 'Search existing' }));
  expect(screen.getByText('Key words')).toBeTruthy();
});

test('search covers whole days', () => {
  const f = searchFilters({ query: ' river ', byDate: true, from: new Date(2026, 11, 1, 15), to: new Date(2026, 11, 3, 9) });
  expect(f.query).toBe('river');
  expect(new Date(f.from!).getTime()).toBe(new Date(2026, 11, 1).getTime());
  expect(new Date(f.to!).getTime()).toBe(new Date(2026, 11, 4).getTime());
  expect(searchFilters({ query: '', byDate: false, from: new Date(), to: new Date() })).toEqual({});
});
