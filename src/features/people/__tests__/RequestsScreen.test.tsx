import { fireEvent, render, screen } from '@testing-library/react-native';

import { FriendRequestsScreen, requestCount } from '../FriendRequestsScreen';
import { approveJoinRequest, listMyJoinRequests } from '../../../api/groups';
import { listIncomingRequests } from '../../../api/people';

jest.mock('expo-router', () => ({ router: { push: jest.fn() }, useFocusEffect: () => undefined }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../api/avatars', () => ({ avatarUrl: () => null }));
jest.mock('../../../api/people', () => ({
  listIncomingRequests: jest.fn(),
  respondFriendRequest: jest.fn(),
  respondFollowRequest: jest.fn(),
}));
jest.mock('../../../api/groups', () => ({
  listMyJoinRequests: jest.fn(),
  approveJoinRequest: jest.fn(),
  declineJoinRequest: jest.fn(),
}));

test('lists friend requests and group join requests, and approves a join', async () => {
  (listIncomingRequests as jest.Mock).mockResolvedValue({ friends: [{ id: 'u2', username: 'bob', displayName: 'Bob' }], follows: [] });
  (listMyJoinRequests as jest.Mock).mockResolvedValue([
    { groupId: 'g1', groupName: 'Friday Game', userId: 'u3', username: 'carol', displayName: 'Carol', requestedAt: '2026-12-01T00:00:00Z' },
  ]);
  (approveJoinRequest as jest.Mock).mockResolvedValue(undefined);
  await render(<FriendRequestsScreen />);
  expect(await screen.findByText('@bob wants to be friends')).toBeTruthy();
  expect(screen.getByText('Group join requests')).toBeTruthy();
  expect(screen.getByText('@carol wants to join Friday Game')).toBeTruthy();
  await fireEvent.press(screen.getAllByRole('button', { name: 'Accept' })[1]);
  expect(approveJoinRequest).toHaveBeenCalledWith('g1', 'u3');
});

test('counts every kind of request', () => {
  expect(requestCount(null)).toBe(0);
  expect(
    requestCount({
      people: { friends: [{ id: 'a', username: 'a', displayName: 'A' }], follows: [{ id: 'b', username: 'b', displayName: 'B' }] },
      joins: [{ groupId: 'g', groupName: 'G', userId: 'c', username: 'c', displayName: 'C', requestedAt: '' }],
    }),
  ).toBe(3);
});
