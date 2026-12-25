import { useCallback, useEffect, useRef, useState } from 'react';

/** Counts up from the last reported duration while `isRunning`. */
export function useElapsed(isRunning: boolean) {
  const startedAtRef = useRef(Date.now());
  const [elapsedMs, setElapsedMs] = useState(0);

  const setElapsed = useCallback((ms: number) => {
    startedAtRef.current = Date.now() - ms;
    setElapsedMs(ms);
  }, []);

  useEffect(() => {
    if (!isRunning) return;
    const timer = setInterval(() => setElapsedMs(Date.now() - startedAtRef.current), 250);
    return () => clearInterval(timer);
  }, [isRunning]);

  return { elapsedMs, setElapsed };
}
