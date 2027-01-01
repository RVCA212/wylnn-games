/**
 * With `?step` in the address time stands still, and only goes on when a
 * script calls `step(ms)`. That makes exact pictures of a moment possible on
 * a machine that needs a second for one.
 */
type Callback = (now: number) => void;

export interface Clock {
  /** One frame: `ms` later, with everything that waits for a frame. */
  step(ms: number): void;
}

export function installClock(): Clock | null {
  if (!new URLSearchParams(location.search).has('step')) return null;
  let now = 1000;
  let next = 1;
  let waiting = new Map<number, Callback>();
  Object.assign(globalThis, { realNow: performance.now.bind(performance) });
  performance.now = () => now;
  window.requestAnimationFrame = (callback) => {
    waiting.set(next, callback);
    return next++;
  };
  window.cancelAnimationFrame = (id) => void waiting.delete(id);
  return {
    step(ms) {
      now += ms;
      const due = waiting;
      waiting = new Map();
      for (const callback of due.values()) callback(now);
    },
  };
}
