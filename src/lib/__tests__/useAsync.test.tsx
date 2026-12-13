import { act, renderHook, waitFor } from '@testing-library/react-native';

import { useAsync } from '../useAsync';

test('loads data and exposes it', async () => {
  const load = jest.fn().mockResolvedValue(42);
  const { result } = await renderHook(() => useAsync(load, []));
  await waitFor(() => expect(result.current.data).toBe(42));
  expect(result.current.loading).toBe(false);
  expect(result.current.error).toBeNull();
});

test('captures errors', async () => {
  const { result } = await renderHook(() => useAsync(() => Promise.reject(new Error('boom')), []));
  await waitFor(() => expect(result.current.error?.message).toBe('boom'));
});

test('reload runs the loader again', async () => {
  let n = 0;
  const { result } = await renderHook(() => useAsync(async () => ++n, []));
  await waitFor(() => expect(result.current.data).toBe(1));
  await act(async () => {
    await result.current.reload();
  });
  expect(result.current.data).toBe(2);
});
