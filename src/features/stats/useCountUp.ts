import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/** How long the hero number takes to count up. */
export const COUNT_UP_MS = 500;

/**
 * A number that counts up from 0 to `target` over half a second (easing out, so it slows as
 * it lands), and again whenever the target changes. It jumps straight there when Reduce Motion
 * is on, and always finishes exactly on the target.
 */
export function useCountUp(target: number, enabled = true): number {
  const [shown, setShown] = useState(enabled ? 0 : target);
  useEffect(() => {
    if (!enabled) return;
    let frame = 0;
    let cancelled = false;
    const run = (reduce: boolean) => {
      if (cancelled) return;
      if (reduce || target === 0) {
        setShown(target);
        return;
      }
      const startedAt = Date.now();
      const step = () => {
        if (cancelled) return;
        const p = Math.min(1, (Date.now() - startedAt) / COUNT_UP_MS);
        const eased = 1 - (1 - p) ** 3;
        setShown(p >= 1 ? target : Math.round(target * eased));
        if (p < 1) frame = requestAnimationFrame(step);
      };
      setShown(0);
      frame = requestAnimationFrame(step);
    };
    AccessibilityInfo.isReduceMotionEnabled().then(run, () => run(false));
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [target, enabled]);
  return enabled ? shown : target;
}
