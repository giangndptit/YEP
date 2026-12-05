import { useCallback, useEffect, useRef, useState } from 'react';

export function usePolling(fn, intervalMs) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const alive = useRef(true);
  const seq = useRef(0); // id of the latest request issued
  const applied = useRef(0); // id of the newest response applied

  const refresh = useCallback(async () => {
    const id = ++seq.current;
    try {
      const d = await fnRef.current();
      // Drop responses that arrive after a newer one (slow poll overtaken by a refresh).
      if (!alive.current || id < applied.current) return;
      applied.current = id;
      setData(d);
      setError(null);
      return d;
    } catch (e) {
      if (alive.current) setError(e);
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    refresh();
    const id = setInterval(refresh, intervalMs);
    return () => {
      alive.current = false;
      clearInterval(id);
    };
  }, [refresh, intervalMs]);

  return { data, error, refresh };
}
