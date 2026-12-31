import { render } from '@testing-library/react-native';

import { usePush } from '../usePush';

let mockTapped: unknown = null;
const mockClear = jest.fn();
let mockHandler: { handleNotification(n: unknown): Promise<{ shouldShowBanner: boolean }> };
jest.mock('expo-notifications', () => ({
  setNotificationHandler: (h: typeof mockHandler) => { mockHandler = h; },
  useLastNotificationResponse: () => mockTapped,
  clearLastNotificationResponse: () => mockClear(),
}));
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (u: string) => mockPush(u) }, usePathname: () => '/session/s1' }));
const mockRegister = jest.fn(() => Promise.resolve());
jest.mock('../push', () => ({
  registerPush: () => mockRegister(),
  pushUrl: (n: { url: string }) => n.url,
}));

function App({ ready }: { ready: boolean }) {
  usePush(ready);
  return null;
}
beforeEach(() => jest.clearAllMocks());

test('a tap that opened the app waits until you are signed in, then opens its page once', async () => {
  mockTapped = { notification: { url: '/night/n1' } };
  const app = await render(<App ready={false} />);
  expect(mockPush).not.toHaveBeenCalled();
  expect(mockRegister).not.toHaveBeenCalled();
  await app.rerender(<App ready />);
  expect(mockRegister).toHaveBeenCalled();
  expect(mockPush).toHaveBeenCalledTimes(1);
  expect(mockPush).toHaveBeenCalledWith('/night/n1');
  expect(mockClear).toHaveBeenCalled();
});

test('stays quiet about the page you are on', async () => {
  mockTapped = null;
  await render(<App ready />);
  expect((await mockHandler.handleNotification({ url: '/session/s1' })).shouldShowBanner).toBe(false);
  expect((await mockHandler.handleNotification({ url: '/session/s2' })).shouldShowBanner).toBe(true);
});
