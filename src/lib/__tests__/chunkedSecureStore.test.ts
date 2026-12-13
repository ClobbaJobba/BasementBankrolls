import { createChunkedSecureStore, MAX_CHUNK_LENGTH } from '../chunkedSecureStore';

// A fake SecureStore that keeps values in memory and rejects values over 2048 chars,
// like the real one may on a phone.
function fakeSecureStore() {
  const data = new Map<string, string>();
  return {
    data,
    getItemAsync: jest.fn(async (key: string) => data.get(key) ?? null),
    setItemAsync: jest.fn(async (key: string, value: string) => {
      if (value.length > 2048) throw new Error('too big');
      data.set(key, value);
    }),
    deleteItemAsync: jest.fn(async (key: string) => {
      data.delete(key);
    }),
  };
}

describe('createChunkedSecureStore', () => {
  test('round-trips a short value', async () => {
    const store = createChunkedSecureStore(fakeSecureStore());
    await store.setItem('session', 'hello');
    expect(await store.getItem('session')).toBe('hello');
  });

  test('round-trips a value much larger than the SecureStore limit', async () => {
    const backing = fakeSecureStore();
    const store = createChunkedSecureStore(backing);
    const big = 'x'.repeat(5000) + 'end';
    await store.setItem('session', big);
    expect(await store.getItem('session')).toBe(big);
    for (const value of backing.data.values()) {
      expect(value.length).toBeLessThanOrEqual(MAX_CHUNK_LENGTH);
    }
  });

  test('returns null for a key that was never set', async () => {
    const store = createChunkedSecureStore(fakeSecureStore());
    expect(await store.getItem('missing')).toBeNull();
  });

  test('removeItem deletes every chunk', async () => {
    const backing = fakeSecureStore();
    const store = createChunkedSecureStore(backing);
    await store.setItem('session', 'y'.repeat(5000));
    await store.removeItem('session');
    expect(backing.data.size).toBe(0);
    expect(await store.getItem('session')).toBeNull();
  });

  test('a shorter value replaces a longer one without leftover chunks', async () => {
    const backing = fakeSecureStore();
    const store = createChunkedSecureStore(backing);
    await store.setItem('session', 'z'.repeat(5000));
    await store.setItem('session', 'short');
    expect(await store.getItem('session')).toBe('short');
    expect(backing.data.size).toBe(2); // the count key + one chunk
  });

  test('returns null if a chunk is missing instead of a corrupted value', async () => {
    const backing = fakeSecureStore();
    const store = createChunkedSecureStore(backing);
    await store.setItem('session', 'q'.repeat(5000));
    backing.data.delete('session.1');
    expect(await store.getItem('session')).toBeNull();
  });
});
