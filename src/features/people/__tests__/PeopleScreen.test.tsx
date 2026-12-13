import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { PeopleScreen } from '../PeopleScreen';
import { listFriends, listIncomingRequests, respondFollowRequest } from '../../../api/people';

jest.mock('expo-router', () => ({ router: { push: jest.fn() }, useFocusEffect: () => undefined }));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../lib/auth', () => ({ useAuth: () => ({ profile: { id: 'me', username: 'me', display_name: 'Me', visibility: 'private' } }) }));
jest.mock('../../../api/people', () => ({
  searchUsers: jest.fn().mockResolvedValue([]),
  listIncomingRequests: jest.fn(),
  listFriends: jest.fn(),
  respondFriendRequest: jest.fn(),
  respondFollowRequest: jest.fn().mockResolvedValue(undefined),
}));

test('shows requests and friends, and accepts a follow request', async () => {
  (listIncomingRequests as jest.Mock).mockResolvedValue({ friends: [], follows: [{ id: 'u3', username: 'carol', displayName: 'Carol' }] });
  (listFriends as jest.Mock).mockResolvedValue([{ id: 'u2', username: 'bob', displayName: 'Bob' }]);
  await render(<PeopleScreen />);
  expect(await screen.findByText('@carol wants to follow you')).toBeTruthy();
  expect(screen.getByText('Friends (1)')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Accept' }));
  await waitFor(() => expect(respondFollowRequest).toHaveBeenCalledWith('u3', true));
});

test('Add friends opens the people search, which is no longer on the Account tab', async () => {
  const { router } = jest.requireMock('expo-router') as { router: { push: jest.Mock } };
  (listIncomingRequests as jest.Mock).mockResolvedValue({ friends: [], follows: [] });
  (listFriends as jest.Mock).mockResolvedValue([]);
  await render(<PeopleScreen />);
  expect(screen.queryByLabelText('Find people')).toBeNull();
  await fireEvent.press(await screen.findByRole('button', { name: 'Add friends' }));
  expect(router.push).toHaveBeenCalledWith('/find-people');
});
