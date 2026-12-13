import { render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import { JoinGroupScreen } from '../JoinGroupScreen';
import { requestToJoin } from '../../../api/groups';

jest.mock('expo-router', () => ({ router: { replace: jest.fn() }, useLocalSearchParams: () => ({ token: 'tok' }) }));
jest.mock('../../../api/groups', () => ({ requestToJoin: jest.fn() }));
const request = requestToJoin as jest.Mock;

beforeEach(() => (router.replace as jest.Mock).mockReset());

test('a new person is told their request was sent', async () => {
  request.mockResolvedValue({ groupId: 'g1', groupName: 'Friday', status: 'requested' });
  await render(<JoinGroupScreen />);
  expect(await screen.findByText('Request sent')).toBeTruthy();
  expect(screen.getByText(/asked to join Friday/)).toBeTruthy();
});

test('a member goes straight to the group', async () => {
  request.mockResolvedValue({ groupId: 'g1', groupName: 'Friday', status: 'member' });
  await render(<JoinGroupScreen />);
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/group/g1'));
});
