import { fireEvent, render, screen } from '@testing-library/react-native';

import { BlockedScreen } from '../BlockedScreen';

let mockPeople = [{ id: 'd', username: 'dave' }];
const mockUnblock = jest.fn((id: string) => {
  mockPeople = mockPeople.filter((p) => p.id !== id);
  return Promise.resolve();
});
jest.mock('expo-router', () => ({ router: {} }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../api/account', () => ({ listBlockedPeople: () => Promise.resolve(mockPeople), unblockUser: (id: string) => mockUnblock(id) }));

test('lists who you blocked and unblocks them', async () => {
  await render(<BlockedScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Unblock @dave' }));
  expect(mockUnblock).toHaveBeenCalledWith('d');
  expect(await screen.findByText('Nobody blocked')).toBeTruthy();
});
