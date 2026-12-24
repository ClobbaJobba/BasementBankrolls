import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

import type { NightInput } from '../../../api/nights';
import { ApiError } from '../../../api/rpc';
import { NightForm } from '../NightForm';
import { gameNight } from '../testNight';

jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('../../../api/groups', () => ({ getGroup: () => Promise.resolve({ id: 'g1', name: 'Friday crew', currency: 'USD' }) }));
jest.mock('../../../api/presets', () => ({ listGroupPresets: () => Promise.resolve([]), listMyPresets: () => Promise.resolve([]) }));
jest.mock('../../../api/chipStacks', () => ({ listGroupChipStacks: () => Promise.resolve([]), listChipStacks: () => Promise.resolve([]) }));
const mockSettings = { variant: 'NLH', smallBlindCents: 10, bigBlindCents: 20 };
jest.mock('../../../api/sessions', () => ({
  getLastSetup: () => Promise.resolve({ gameKind: 'poker_cash', settings: mockSettings, moneyMode: 'settle', presetName: null, presetId: null }),
}));

test("scheduling starts from last time's setup", async () => {
  const onSave = jest.fn((_n: NightInput) => Promise.resolve());
  await render(<NightForm groupId="g1" submitTitle="Schedule game" onSave={onSave} />);
  expect(await screen.findByText('Same as last time')).toBeTruthy();
  expect(screen.getByText('NLH $0.10/$0.20')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Place'), 'My place');
  await fireEvent.changeText(screen.getByLabelText('Seats'), '1');
  expect(screen.getByText('Use 2 to 50, or leave it blank for no limit.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Schedule game' }));
  expect(onSave).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByLabelText('Seats'), '6');
  await fireEvent.press(screen.getByRole('button', { name: 'Schedule game' }));
  await waitFor(() => expect(onSave).toHaveBeenCalled());
  expect(onSave.mock.calls[0][0]).toMatchObject({ place: 'My place', seats: 6, moneyMode: 'settle', settings: mockSettings, gameKind: 'poker_cash', presetId: null });
  expect(onSave.mock.calls[0][0].startsAt.getHours()).toBe(20);
});

test('changing a night keeps what it had, and a problem is explained', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const onSave = jest.fn((_n: NightInput) => Promise.reject(new ApiError('night_closed')));
  const night = gameNight({ address: '12 Elm St', seats: 8, note: 'Bring cash', presetName: '$20 Friday', presetId: 'p1' });
  await render(<NightForm groupId="g1" night={night} submitTitle="Save changes" onSave={onSave} />);
  expect(await screen.findByText('$20 Friday')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(alert).toHaveBeenCalledWith("Couldn't save the changes", 'This game has already started or been called off.'));
  expect(onSave.mock.calls[0][0]).toMatchObject({ address: '12 Elm St', seats: 8, note: 'Bring cash', presetId: 'p1', settings: night.settings });
  expect(onSave.mock.calls[0][0].startsAt.toISOString()).toBe(night.startsAt);
  alert.mockRestore();
});
