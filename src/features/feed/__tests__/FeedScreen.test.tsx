import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { getFeed } from '../../../api/feed';
import { FeedScreen } from '../FeedScreen';

jest.mock('expo-router', () => ({ router: { push: jest.fn() }, useFocusEffect: () => undefined }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../lib/auth', () => ({ useAuth: () => ({ profile: { id: 'u1' } }) }));
jest.mock('../../../api/photos', () => ({ signPhotoUrls: () => Promise.resolve({}) }));
jest.mock('../../../api/feed', () => ({ getFeed: jest.fn(), markFeedSeen: jest.fn().mockResolvedValue(undefined) }));

const feed = getFeed as jest.Mock;

beforeEach(() => feed.mockReset().mockResolvedValue([]));

test('opens on All, and Friends switches to everyone\'s own posts', async () => {
  await render(<FeedScreen />);
  await waitFor(() => expect(feed).toHaveBeenCalledWith({ view: 'all', userId: undefined, limit: 20 }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Friends' }));
  await waitFor(() => expect(feed).toHaveBeenCalledWith({ view: 'people', userId: undefined, limit: 20 }));
});
