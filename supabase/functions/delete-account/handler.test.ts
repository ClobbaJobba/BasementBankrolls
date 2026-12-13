/**
 * @jest-environment node
 */
import { handleDeleteAccount, type DeleteAccountDeps } from './handler';

function deps(overrides: Partial<DeleteAccountDeps> = {}): DeleteAccountDeps {
  return {
    getUserId: jest.fn().mockResolvedValue('u1'),
    revokeApple: jest.fn().mockResolvedValue(true),
    anonymizeUser: jest.fn().mockResolvedValue(undefined),
    deleteAuthUser: jest.fn().mockResolvedValue(undefined),
    log: jest.fn(),
    ...overrides,
  };
}

const post = (body: unknown, auth = 'Bearer token') =>
  new Request('http://x/delete-account', {
    method: 'POST',
    headers: auth ? { Authorization: auth } : {},
    body: JSON.stringify(body),
  });

test('revokes Apple, anonymizes, then deletes the sign-in account', async () => {
  const d = deps();
  const res = await handleDeleteAccount(post({ authorizationCode: 'code1' }), d);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ deleted: true, appleRevoked: true });
  expect(d.revokeApple).toHaveBeenCalledWith('code1');
  expect(d.anonymizeUser).toHaveBeenCalledWith('u1');
  expect(d.deleteAuthUser).toHaveBeenCalledWith('u1');
});

test('signed-out requests are refused and nothing is deleted', async () => {
  const d = deps({ getUserId: jest.fn().mockResolvedValue(null) });
  const res = await handleDeleteAccount(post({}), d);
  expect(res.status).toBe(401);
  expect(d.anonymizeUser).not.toHaveBeenCalled();
});

test('an Apple failure still deletes the data, and is logged', async () => {
  const d = deps({ revokeApple: jest.fn().mockRejectedValue(new Error('apple down')) });
  const res = await handleDeleteAccount(post({ authorizationCode: 'code1' }), d);
  expect(await res.json()).toEqual({ deleted: true, appleRevoked: false });
  expect(d.deleteAuthUser).toHaveBeenCalled();
  expect(d.log).toHaveBeenCalled();
});

test('a database failure reports an error and keeps the sign-in account', async () => {
  const d = deps({ anonymizeUser: jest.fn().mockRejectedValue(new Error('boom')) });
  const res = await handleDeleteAccount(post({ authorizationCode: 'c' }), d);
  expect(res.status).toBe(500);
  expect(d.deleteAuthUser).not.toHaveBeenCalled();
});

test('only POST is accepted', async () => {
  const res = await handleDeleteAccount(new Request('http://x', { method: 'GET' }), deps());
  expect(res.status).toBe(405);
});

test('email accounts (no Apple code) are deleted without calling Apple or logging', async () => {
  const d = deps();
  const res = await handleDeleteAccount(post({}), d);
  expect(await res.json()).toEqual({ deleted: true, appleRevoked: false });
  expect(d.revokeApple).not.toHaveBeenCalled();
  expect(d.log).not.toHaveBeenCalled();
  expect(d.deleteAuthUser).toHaveBeenCalledWith('u1');
});
