import { fireEvent, render, screen } from '@testing-library/react-native';

import { LogsScreen } from '../LogsScreen';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (p: string) => mockPush(p) } }));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../lib/auth', () => ({ useAuth: () => ({ profile: { id: 'me' } }) }));
const mockFeedList = jest.fn((_props: unknown) => null);
jest.mock('../../feed/FeedList', () => ({ FeedList: (props: unknown) => mockFeedList(props) }));

test('shows your logs and a New log button', async () => {
  await render(<LogsScreen />);
  expect(screen.getByText('Your logs')).toBeTruthy();
  expect(mockFeedList).toHaveBeenCalledWith(expect.objectContaining({ view: 'people', userId: 'me' }));
  await fireEvent.press(screen.getByRole('button', { name: 'New log' }));
  expect(mockPush).toHaveBeenCalledWith('/log/new');
});
