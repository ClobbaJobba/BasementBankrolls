import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { PresetsScreen } from '../PresetsScreen';
import { createPreset, listPresets } from '../../../api/presets';

jest.mock('expo-router', () => ({ Stack: { Screen: () => null }, useLocalSearchParams: () => ({ id: 'g1' }) }));
jest.mock('../../../api/groups', () => ({ getGroup: jest.fn().mockResolvedValue({ id: 'g1', currency: 'USD' }) }));
jest.mock('../../../api/presets', () => ({
  listPresets: jest.fn(),
  createPreset: jest.fn(),
  updatePreset: jest.fn(),
  deletePreset: jest.fn(),
}));

const list = listPresets as jest.Mock;
const create = createPreset as jest.Mock;

beforeEach(() => {
  list.mockReset();
  create.mockReset();
});

test('lists saved presets with their stakes', async () => {
  list.mockResolvedValue([{ id: 'p1', name: 'Friday', settings: { variant: 'NLH', smallBlindCents: 10, bigBlindCents: 20 } }]);
  await render(<PresetsScreen />);
  expect(await screen.findByText('Friday')).toBeTruthy();
  expect(screen.getByText('NLH $0.10/$0.20')).toBeTruthy();
});

test('adds a preset in cents', async () => {
  list.mockResolvedValue([]);
  create.mockResolvedValue({ id: 'p2' });
  await render(<PresetsScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Add a preset' }));
  await fireEvent.changeText(screen.getByLabelText('Name'), 'Dime game');
  await fireEvent.changeText(screen.getByLabelText('Small blind'), '0.10');
  await fireEvent.changeText(screen.getByLabelText('Big blind'), '0.05');
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByText('The big blind must be at least the small blind.')).toBeTruthy();
  expect(create).not.toHaveBeenCalled();

  await fireEvent.changeText(screen.getByLabelText('Big blind'), '0.20');
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(create).toHaveBeenCalledWith('g1', 'Dime game', { variant: 'NLH', smallBlindCents: 10, bigBlindCents: 20 }, undefined, 'bank'),
  );
});

test('a preset can remember settle up after', async () => {
  list.mockResolvedValue([]);
  create.mockResolvedValue({ id: 'p3' });
  await render(<PresetsScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Add a preset' }));
  await fireEvent.changeText(screen.getByLabelText('Name'), 'No bank');
  await fireEvent.changeText(screen.getByLabelText('Small blind'), '0.10');
  await fireEvent.changeText(screen.getByLabelText('Big blind'), '0.20');
  await fireEvent.press(screen.getByRole('radio', { name: 'Settle up after' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(create).toHaveBeenCalledWith('g1', 'No bank', { variant: 'NLH', smallBlindCents: 10, bigBlindCents: 20 }, undefined, 'settle'),
  );
});
