import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { addGuest, listBusyGuestIds, listMyGuests } from '../../../api/guests';
import { AddGuestSheet, guestRecord } from '../AddGuestSheet';

jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../api/guests', () => ({
  ...jest.requireActual('../../../api/guests'),
  listMyGuests: jest.fn(),
  listBusyGuestIds: jest.fn(),
  addGuest: jest.fn(),
}));

const guest = (id: string, displayName: string, groupId = 'g1') => ({
  id,
  groupId,
  groupName: 'Friday crew',
  currency: 'USD',
  displayName,
  sessionsPlayed: 6,
  resultCents: -4000,
});

beforeEach(() => {
  (listMyGuests as jest.Mock).mockReset().mockResolvedValue([
    guest('dave', 'Dave K.'),
    guest('jo', 'Jo'),
    guest('pat', 'Pat'),
    guest('seated', 'Already here'),
    guest('x', 'Other group', 'g2'),
  ]);
  (listBusyGuestIds as jest.Mock).mockReset().mockResolvedValue(['pat']);
  (addGuest as jest.Mock).mockReset();
});

const renderSheet = (onSeat = jest.fn().mockResolvedValue(undefined), onClose = jest.fn()) =>
  render(<AddGuestSheet groupId="g1" groupName="Friday crew" seatedGuestIds={['seated']} onSeat={onSeat} onClose={onClose} />);

test('guestRecord shows sessions and net', () => {
  expect(guestRecord({ sessionsPlayed: 6, resultCents: -4000, currency: 'USD' })).toBe('6 sessions · -$40.00');
  expect(guestRecord({ sessionsPlayed: 1, resultCents: 1500, currency: 'USD' })).toBe('1 session · +$15.00');
  expect(guestRecord({ sessionsPlayed: 0, resultCents: 0, currency: 'USD' })).toBe('No sessions yet');
});

test("lists this group's guests not at the table, with anyone in another live session busy", async () => {
  const onSeat = jest.fn().mockResolvedValue(undefined);
  const onClose = jest.fn();
  await renderSheet(onSeat, onClose);
  expect(await screen.findByText('Dave K.')).toBeTruthy();
  expect(screen.queryByText('Already here')).toBeNull();
  expect(screen.queryByText('Other group')).toBeNull();
  expect(listBusyGuestIds).toHaveBeenCalledWith(['dave', 'jo', 'pat']);
  expect(screen.getByText('In another live session')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Seat Pat' })).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Seat Jo' }));
  await waitFor(() => expect(onSeat).toHaveBeenCalledWith('jo'));
  expect(onClose).toHaveBeenCalled();
});

test('a new guest is made and seated in one go', async () => {
  (addGuest as jest.Mock).mockResolvedValue('new1');
  const onSeat = jest.fn().mockResolvedValue(undefined);
  await renderSheet(onSeat);
  await fireEvent.changeText(await screen.findByLabelText("New guest's name"), '  Sam  ');
  await fireEvent.press(screen.getByRole('button', { name: 'Add and seat the new guest' }));
  await waitFor(() => expect(onSeat).toHaveBeenCalledWith('new1'));
  expect(addGuest).toHaveBeenCalledWith('g1', 'Sam');
});

test('a guest who turns out to be busy shows why, and the sheet stays open', async () => {
  const onSeat = jest.fn().mockRejectedValue({ message: 'guest_in_live_session' });
  const onClose = jest.fn();
  await renderSheet(onSeat, onClose);
  await fireEvent.press(await screen.findByRole('button', { name: 'Seat Dave K.' }));
  expect(await screen.findByText("They're in another live session. Cash them out there first.")).toBeTruthy();
  expect(onClose).not.toHaveBeenCalled();
});
