import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { claimGuest, dropGuestClaim, type GuestClaim } from '../../../api/claims';
import { mergeGuest, type Guest } from '../../../api/guests';
import { ApiError } from '../../../api/rpc';
import { ClaimGuest } from '../ClaimGuest';
import { GuestClaims } from '../GuestClaims';

jest.mock('expo-router', () => ({ router: {}, Stack: { Screen: () => null }, useLocalSearchParams: () => ({}) }));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../api/claims', () => ({ claimGuest: jest.fn(), dropGuestClaim: jest.fn() }));
jest.mock('../../../api/guests', () => ({ mergeGuest: jest.fn() }));

const mike = { id: 'gm', groupId: 'g1', displayName: 'Big Mike', sessionsPlayed: 3 } as Guest;
const claim: GuestClaim = { groupId: 'g1', groupName: 'Friday crew', userId: 'me', userName: 'Michael', guestId: 'gm', guestName: 'Big Mike' };
const reload = jest.fn().mockResolvedValue(undefined);

beforeEach(() => {
  reload.mockClear();
  (claimGuest as jest.Mock).mockReset().mockResolvedValue(undefined);
  (dropGuestClaim as jest.Mock).mockReset().mockResolvedValue(undefined);
  (mergeGuest as jest.Mock).mockReset().mockResolvedValue(3);
});

test('a new member picks the guest they were', async () => {
  await render(<ClaimGuest groupId="g1" myId="me" guests={[mike]} claim={null} onChange={reload} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Find my name' }));
  await fireEvent.press(screen.getByRole('button', { name: 'I was Big Mike' }));
  await waitFor(() => expect(claimGuest).toHaveBeenCalledWith('gm'));
  await waitFor(() => expect(reload).toHaveBeenCalled());
});

test('a guest you sat with is turned down with the reason', async () => {
  (claimGuest as jest.Mock).mockRejectedValue(new ApiError('both_in_session', 'both_in_session', 'Opening night'));
  await render(<ClaimGuest groupId="g1" myId="me" guests={[mike]} claim={null} onChange={reload} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Find my name' }));
  await fireEvent.press(screen.getByRole('button', { name: 'I was Big Mike' }));
  expect(await screen.findByText("You both played Opening night, so that guest can't have been you.")).toBeTruthy();
});

test('a waiting claim can be taken back', async () => {
  await render(<ClaimGuest groupId="g1" myId="me" guests={[]} claim={claim} onChange={reload} />);
  expect(screen.getByText("Waiting to confirm you're Big Mike")).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Take it back' }));
  await waitFor(() => expect(dropGuestClaim).toHaveBeenCalledWith('g1', 'me'));
});

test('an owner confirms a claim after a warning, or says no', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await render(<GuestClaims claims={[claim]} onChange={reload} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Confirm Michael was Big Mike' }));
  expect(mergeGuest).not.toHaveBeenCalled();
  expect(alert.mock.calls[0][1]).toContain("can't be undone");
  (alert.mock.calls[0][2] as { text: string; onPress?: () => void }[]).find((b) => b.text === 'Yes, merge them')?.onPress?.();
  await waitFor(() => expect(mergeGuest).toHaveBeenCalledWith('gm', 'me'));
  await fireEvent.press(screen.getByRole('button', { name: "Michael wasn't Big Mike" }));
  await waitFor(() => expect(dropGuestClaim).toHaveBeenCalledWith('g1', 'me'));
  alert.mockRestore();
});
