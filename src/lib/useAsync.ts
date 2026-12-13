import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react';

export interface AsyncState<T> {
  data: T | null;
  error: Error | null;
  loading: boolean;
  /** Runs the loader again (e.g. after a change, or pull-to-refresh). */
  reload(): Promise<void>;
}

/** Runs an async loader when the screen opens (and when deps change), tracking loading and errors. */
export function useAsync<T>(load: () => Promise<T>, deps: DependencyList): AsyncState<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(true);
  const loadRef = useRef(load);
  const mounted = useRef(true);

  useEffect(() => {
    loadRef.current = load;
  });

  const run = useCallback(async () => {
    try {
      const value = await loadRef.current();
      if (mounted.current) {
        setData(value);
        setError(null);
      }
    } catch (e) {
      if (mounted.current) setError(e instanceof Error ? e : new Error(String(e)));
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, []);

  const reload = useCallback(async () => {
    setLoading(true);
    await run();
  }, [run]);

  useEffect(() => {
    mounted.current = true;
    loadRef.current = load;
    void run();
    return () => {
      mounted.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return { data, error, loading, reload };
}
