import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { NotificationSettings } from '../NotificationSettings';

let mockStatus = 'on';
const mockAsk = jest.fn(() => Promise.resolve('on'));
jest.mock('../../../lib/push', () => ({ getPushStatus: () => Promise.resolve(mockStatus), askForPush: () => mockAsk() }));
const mockSet = jest.fn((_m: string[]) => Promise.resolve());
jest.mock('../../../api/push', () => ({
  PUSH_KINDS: ['nights', 'live', 'debts', 'people'],
  getMutedPush: () => Promise.resolve(['debts']),
  setMutedPush: (m: string[]) => mockSet(m),
}));

test('a switch for each kind', async () => {
  mockStatus = 'on';
  await render(<NotificationSettings />);
  expect((await screen.findByLabelText('Debts')).props.value).toBe(false);
  expect(screen.getByLabelText('Live games').props.value).toBe(true);
  await fireEvent(screen.getByLabelText('Live games'), 'valueChange', false);
  expect(mockSet).toHaveBeenCalledWith(['debts', 'live']);
  expect(screen.getByLabelText('Live games').props.value).toBe(false);
});

test('one that could not be saved goes back', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  mockSet.mockRejectedValueOnce(new Error('offline'));
  await render(<NotificationSettings />);
  await fireEvent(await screen.findByLabelText('Live games'), 'valueChange', false);
  await waitFor(() => expect(alert).toHaveBeenCalled());
  expect(screen.getByLabelText('Live games').props.value).toBe(true);
});

test('asks, or points to iPhone Settings after a no', async () => {
  mockStatus = 'ask';
  const first = await render(<NotificationSettings />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Turn on notifications' }));
  expect(await screen.findByLabelText('Debts')).toBeTruthy();
  await first.unmount();
  mockStatus = 'off';
  await render(<NotificationSettings />);
  expect(await screen.findByRole('button', { name: 'Open iPhone Settings' })).toBeTruthy();
});
