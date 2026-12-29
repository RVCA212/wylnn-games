import { useCallback, useEffect, useRef, useState } from 'react';
import { storage } from '@wylnn/sdk';

/**
 * Like `usePersistentState`, but it draws the screen before it saves. A save copies every day's letters to the app,
 * and a key press must not wait for that. The wait is as short as it can be, because the app may close at any time.
 */
export function useSavedState<T>(key: string, initialValue: T): [value: T, setValue: (next: (previous: T) => T) => void, loaded: boolean] {
  const [value, setValue] = useState(initialValue);
  const [loaded, setLoaded] = useState(false);
  const latest = useRef(value);
  const waiting = useRef(false);

  useEffect(() => {
    let cancelled = false;
    storage.get<T>(key).then((stored) => {
      if (cancelled || stored === null) return;
      latest.current = stored;
      setValue(stored);
    }).catch(() => {
      // Unreadable save data counts as nothing saved yet.
    }).finally(() => {
      if (!cancelled) setLoaded(true);
    });
    return () => { cancelled = true; };
  }, [key]);

  const update = useCallback((next: (previous: T) => T) => {
    latest.current = next(latest.current);
    setValue(latest.current);
    if (waiting.current) return;
    waiting.current = true;
    setTimeout(() => {
      waiting.current = false;
      storage.set(key, latest.current).catch(() => {
        // The next change saves everything again.
      });
    }, 0);
  }, [key]);

  return [value, update, loaded];
}
