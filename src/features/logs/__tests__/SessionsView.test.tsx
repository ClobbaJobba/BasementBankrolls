import { fireEvent, render, screen } from '@testing-library/react-native';

import { SessionsView } from '../SessionsView';
import { searchFilters } from '../useGameSearch';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (p: string) => mockPush(p) } }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../lib/auth', () => ({ useAuth: () => ({ profile: { id: 'me' } }) }));
jest.mock('../../../api/groups', () => ({ listMyGroups: () => Promise.resolve([]) }));
const mockFeedList = jest.fn((_props: unknown) => null);
jest.mock('../../feed/FeedList', () => ({ FeedList: (props: unknown) => mockFeedList(props) }));

test('your games by month, with search pinned at the top', async () => {
  await render(<SessionsView />);
  expect(mockFeedList).toHaveBeenLastCalledWith(expect.objectContaining({ view: 'people', userId: 'me', months: true, filters: {} }));
  // Nothing narrowed: the empty card offers to add an outside game.
  const props = mockFeedList.mock.lastCall?.[0] as { empty?: { action?: { onPress(): void } } };
  props.empty?.action?.onPress();
  expect(mockPush).toHaveBeenCalledWith('/log/new');
  expect(screen.getByLabelText('Search your games')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Search between dates' }));
  expect(screen.getByText('to')).toBeTruthy();
  // Searching by date narrows the list, so an empty result is the plain "No games match."
  expect(mockFeedList).toHaveBeenLastCalledWith(expect.objectContaining({ empty: undefined }));
});

test('search covers whole days', () => {
  const f = searchFilters({ query: ' river ', byDate: true, from: new Date(2026, 11, 1, 15), to: new Date(2026, 11, 3, 9) });
  expect(f.query).toBe('river');
  expect(new Date(f.from!).getTime()).toBe(new Date(2026, 11, 1).getTime());
  expect(new Date(f.to!).getTime()).toBe(new Date(2026, 11, 4).getTime());
  expect(searchFilters({ query: '', byDate: false, from: new Date(), to: new Date() })).toEqual({});
});
