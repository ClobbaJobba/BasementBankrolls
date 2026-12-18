import { act, renderHook } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import { COUNT_UP_MS, useCountUp } from '../useCountUp';

beforeEach(() => jest.useFakeTimers({ now: 0 }));
afterEach(() => jest.useRealTimers());

async function advance(ms: number) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
}

test('counts up from 0, passing numbers in between, and lands exactly on the target', async () => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  const { result } = await renderHook(() => useCountUp(41250));
  await advance(0);
  expect(result.current).toBe(0);
  await advance(COUNT_UP_MS / 2);
  expect(result.current).toBeGreaterThan(0);
  expect(result.current).toBeLessThan(41250);
  await advance(COUNT_UP_MS);
  expect(result.current).toBe(41250);
});

test('with Reduce Motion on it shows the figure straight away', async () => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  const { result } = await renderHook(() => useCountUp(-1500));
  await advance(0);
  expect(result.current).toBe(-1500);
});

test('turned off (the shared picture), it is always the real figure', async () => {
  const { result } = await renderHook(() => useCountUp(900, false));
  expect(result.current).toBe(900);
});
