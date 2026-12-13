/**
 * Stores long values in the iPhone's secure keychain (Expo SecureStore).
 *
 * SecureStore only reliably holds values up to 2048 characters, but a signed-in
 * Supabase session is often longer. This splits a value into chunks:
 *   "<key>.count" -> how many chunks there are
 *   "<key>.0", "<key>.1", ... -> the pieces
 * and puts them back together when read.
 */

export const MAX_CHUNK_LENGTH = 2000;

export interface SecureStoreLike {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

export interface AuthStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

const countKey = (key: string) => `${key}.count`;
const chunkKey = (key: string, index: number) => `${key}.${index}`;

export function createChunkedSecureStore(store: SecureStoreLike): AuthStorage {
  async function readCount(key: string): Promise<number> {
    const raw = await store.getItemAsync(countKey(key));
    const count = raw === null ? 0 : Number.parseInt(raw, 10);
    return Number.isFinite(count) && count > 0 ? count : 0;
  }

  async function removeItem(key: string): Promise<void> {
    const count = await readCount(key);
    for (let i = 0; i < count; i++) {
      await store.deleteItemAsync(chunkKey(key, i));
    }
    await store.deleteItemAsync(countKey(key));
  }

  return {
    async getItem(key) {
      const count = await readCount(key);
      if (count === 0) return null;
      const parts: string[] = [];
      for (let i = 0; i < count; i++) {
        const part = await store.getItemAsync(chunkKey(key, i));
        if (part === null) return null; // a missing piece means the value is unusable
        parts.push(part);
      }
      return parts.join('');
    },

    async setItem(key, value) {
      await removeItem(key);
      const chunks: string[] = [];
      for (let i = 0; i < value.length; i += MAX_CHUNK_LENGTH) {
        chunks.push(value.slice(i, i + MAX_CHUNK_LENGTH));
      }
      if (chunks.length === 0) chunks.push('');
      for (let i = 0; i < chunks.length; i++) {
        await store.setItemAsync(chunkKey(key, i), chunks[i]);
      }
      await store.setItemAsync(countKey(key), String(chunks.length));
    },

    removeItem,
  };
}
