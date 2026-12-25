import { fireEvent, render, screen } from '@testing-library/react-native';

import { FriendRequestsScreen, requestCount } from '../FriendRequestsScreen';
import { approveJoinRequest, declineJoinRequest, listMyJoinRequests } from '../../../api/groups';
import { listIncomingRequests, respondFollowRequest } from '../../../api/people';

jest.mock('expo-router', () => ({ router: { push: jest.fn() }, useFocusEffect: () => undefined }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../api/avatars', () => ({ avatarUrl: () => null }));
jest.mock('../../../api/people', () => ({
  listIncomingRequests: jest.fn(),
  respondFollowRequest: jest.fn(),
}));
jest.mock('../../../api/groups', () => ({
  listMyJoinRequests: jest.fn(),
  approveJoinRequest: jest.fn(),
  declineJoinRequest: jest.fn(),
}));

test('lists follow requests and group join requests, and approves a join', async () => {
  (listIncomingRequests as jest.Mock).mockResolvedValue({ follows: [{ id: 'u2', username: 'bob', displayName: 'Bob' }] });
  (listMyJoinRequests as jest.Mock).mockResolvedValue([
    { groupId: 'g1', groupName: 'Friday Game', userId: 'u3', username: 'carol', displayName: 'Carol', requestedAt: '2026-12-01T00:00:00Z' },
  ]);
  for (const f of [approveJoinRequest, declineJoinRequest, respondFollowRequest]) (f as jest.Mock).mockResolvedValue(undefined);
  await render(<FriendRequestsScreen />);
  expect(await screen.findByText('Follow requests · 1')).toBeTruthy();
  expect(screen.getByText('@bob')).toBeTruthy();
  expect(screen.getByText('Join requests · 1')).toBeTruthy();
  expect(screen.getByText('@carol')).toBeTruthy();
  expect(screen.getByText('Friday Game')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Accept Bob' }));
  expect(respondFollowRequest).toHaveBeenCalledWith('u2', true);
  await fireEvent.press(screen.getByRole('button', { name: 'Approve Carol' }));
  expect(approveJoinRequest).toHaveBeenCalledWith('g1', 'u3');
  await fireEvent.press(screen.getByRole('button', { name: 'Decline Carol' }));
  expect(declineJoinRequest).toHaveBeenCalledWith('g1', 'u3');
});

test('nothing waiting shows All caught up', async () => {
  (listIncomingRequests as jest.Mock).mockResolvedValue({ follows: [] });
  (listMyJoinRequests as jest.Mock).mockResolvedValue([]);
  await render(<FriendRequestsScreen />);
  expect(await screen.findByText('All caught up')).toBeTruthy();
});

test('counts every kind of request', () => {
  expect(requestCount(null)).toBe(0);
  expect(
    requestCount({
      people: { follows: [{ id: 'a', username: 'a', displayName: 'A' }, { id: 'b', username: 'b', displayName: 'B' }] },
      joins: [{ groupId: 'g', groupName: 'G', userId: 'c', username: 'c', displayName: 'C', requestedAt: '' }],
    }),
  ).toBe(3);
});
