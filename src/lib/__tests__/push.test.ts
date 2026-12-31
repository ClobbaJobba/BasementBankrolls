import { forgetPush, getPushStatus, pushUrl, registerPush } from '../push';

let mockPermission = { granted: true, canAskAgain: true };
let mockConfig: unknown = { extra: { eas: { projectId: 'p1' } } };
const mockGetToken = jest.fn((_o: unknown) => Promise.resolve({ data: 'ExponentPushToken[x]' }));
jest.mock('expo-notifications', () => ({
  getPermissionsAsync: () => Promise.resolve(mockPermission),
  getExpoPushTokenAsync: (o: unknown) => mockGetToken(o),
}));
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { executionEnvironment: 'standalone', get expoConfig() { return mockConfig; } },
  ExecutionEnvironment: { StoreClient: 'storeClient' },
}));
const mockSave = jest.fn((..._a: string[]) => Promise.resolve());
const mockRemove = jest.fn((_t: string) => Promise.resolve());
jest.mock('../../api/push', () => ({ savePushToken: (...a: string[]) => mockSave(...a), removePushToken: (t: string) => mockRemove(t) }));

beforeEach(async () => {
  await forgetPush();
  jest.clearAllMocks();
  mockPermission = { granted: true, canAskAgain: true };
  mockConfig = { extra: { eas: { projectId: 'p1' } } };
});

const notification = (url: unknown) => ({ request: { content: { data: { url } } } }) as never;

test('the phone is saved once, and forgotten on sign out', async () => {
  await registerPush();
  await registerPush();
  expect(mockGetToken).toHaveBeenCalledWith({ projectId: 'p1' });
  expect(mockSave).toHaveBeenCalledTimes(1);
  expect(mockSave).toHaveBeenCalledWith('ExponentPushToken[x]', expect.any(String));
  await forgetPush();
  expect(mockRemove).toHaveBeenCalledWith('ExponentPushToken[x]');
  await registerPush();
  expect(mockSave).toHaveBeenCalledTimes(2);
});

test('a failed save is tried again next time', async () => {
  mockSave.mockRejectedValueOnce(new Error('offline'));
  await registerPush();
  await registerPush();
  expect(mockSave).toHaveBeenCalledTimes(2);
});

test('signing out still works when the phone cannot be removed', async () => {
  await registerPush();
  mockRemove.mockRejectedValueOnce(new Error('offline'));
  await expect(forgetPush()).resolves.toBeUndefined();
});

test('what the person has answered', async () => {
  expect(await getPushStatus()).toBe('on');
  mockPermission = { granted: false, canAskAgain: true };
  expect(await getPushStatus()).toBe('ask');
  mockPermission = { granted: false, canAskAgain: false };
  expect(await getPushStatus()).toBe('off');
  await registerPush();
  expect(mockSave).not.toHaveBeenCalled();
  mockConfig = {};
  expect(await getPushStatus()).toBe('unavailable');
});

test("only opens the app's own pages", () => {
  expect(pushUrl(notification('/night/n1'))).toBe('/night/n1');
  expect(pushUrl(notification('/requests'))).toBe('/requests');
  expect(pushUrl(notification('https://example.com'))).toBeNull();
  expect(pushUrl(notification('/settings'))).toBeNull();
  expect(pushUrl(notification(undefined))).toBeNull();
});
