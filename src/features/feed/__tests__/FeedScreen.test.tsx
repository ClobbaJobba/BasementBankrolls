import { fireEvent, render, screen } from '@testing-library/react-native';

import { FeedScreen } from '../FeedScreen';

const mockPush = jest.fn();
const mockNavigate = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: (p: string) => mockPush(p), navigate: (p: string) => mockNavigate(p) },
  useFocusEffect: () => undefined,
}));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../lib/auth', () => ({ useAuth: () => ({ profile: { id: 'me' } }) }));
jest.mock('../../../api/photos', () => ({ signPhotoUrls: () => Promise.resolve({}) }));
let mockResolve: (posts: unknown[]) => void = () => undefined;
jest.mock('../../../api/feed', () => ({
  getFeed: () => new Promise((resolve) => (mockResolve = resolve)),
  markFeedSeen: () => Promise.resolve(),
}));

test('pinned view tabs, skeleton posts while loading, then a friendly empty card', async () => {
  await render(<FeedScreen />);
  expect(screen.getByRole('tab', { name: 'All' })).toBeTruthy();
  expect(screen.getAllByLabelText('Loading')).toHaveLength(2);
  mockResolve([]);
  expect(await screen.findByText('Your feed is quiet')).toBeTruthy();
  expect(screen.queryByLabelText('Loading')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Find people' }));
  expect(mockPush).toHaveBeenCalledWith('/find?tab=people');
});

test('the Sessions tab points to Groups when empty', async () => {
  await render(<FeedScreen />);
  await fireEvent.press(screen.getByRole('tab', { name: 'Sessions' }));
  mockResolve([]);
  expect(await screen.findByText('No sessions yet')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Go to Groups' }));
  expect(mockNavigate).toHaveBeenCalledWith('/');
});
