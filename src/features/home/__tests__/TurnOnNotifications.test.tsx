import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { TurnOnNotifications } from '../TurnOnNotifications';

let mockStatus = 'ask';
const mockAsk = jest.fn(() => Promise.resolve('on'));
jest.mock('../../../lib/push', () => ({ getPushStatus: () => Promise.resolve(mockStatus), askForPush: () => mockAsk() }));
const mockStore: Record<string, string> = {};
jest.mock('expo-secure-store', () => ({
  getItemAsync: (k: string) => Promise.resolve(mockStore[k] ?? null),
  setItemAsync: (k: string, v: string) => { mockStore[k] = v; return Promise.resolve(); },
}));

test('asks once, and never again after an answer', async () => {
  const first = await render(<TurnOnNotifications />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Not now' }));
  expect(mockAsk).not.toHaveBeenCalled();
  expect(screen.queryByText('Know when it needs you')).toBeNull();
  await first.unmount();
  await render(<TurnOnNotifications />);
  await act(async () => undefined);
  expect(screen.queryByText('Know when it needs you')).toBeNull();
});

test('turning them on asks iOS; nothing shows once iOS has an answer', async () => {
  for (const k of Object.keys(mockStore)) delete mockStore[k];
  const first = await render(<TurnOnNotifications />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Turn on notifications' }));
  expect(mockAsk).toHaveBeenCalled();
  await first.unmount();
  for (const k of Object.keys(mockStore)) delete mockStore[k];
  mockStatus = 'on';
  await render(<TurnOnNotifications />);
  await act(async () => undefined);
  expect(screen.queryByText('Know when it needs you')).toBeNull();
});
