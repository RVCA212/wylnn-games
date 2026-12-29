/**
 * Work that takes long is cut into slices, so that the phone can show pictures in between. Such work calls its `Rest`
 * again and again, and waits for what it gives back.
 */
export type Rest = () => Promise<void> | void;

/** Lets the phone do what else there is to do. */
export const breathe = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/** A `Rest` that only pauses after this many milliseconds of work. */
export function createRest(slice = 12): Rest {
  let from = Date.now();
  return () => {
    if (Date.now() - from < slice) return undefined;
    return breathe().then(() => {
      from = Date.now();
    });
  };
}
