/** What just happened, for the sounds, the dust and the camera. The rules write it down, the others read it once a picture. */
export const EVENT = {
  /** A hand or a foot of the gorilla comes down. */
  step: 0,
  /** An arm goes through the air. */
  swing: 1,
  /** The gorilla hits a man. */
  hit: 2,
  /** A man is out. */
  out: 3,
  slam: 4,
  /** A body hits the ground. */
  land: 5,
  /** A man hits the gorilla. */
  punch: 6,
  grab: 7,
  hurl: 8,
  roar: 9,
  /** A fist on the chest. */
  beat: 10,
  /** Out of the heap. */
  burst: 11,
  /** The men have him down. */
  heap: 12,
  won: 13,
  lost: 14,
  /** A man screams. */
  cry: 15,
  charge: 16,
  /** One pull at the men on his back. */
  tug: 17,
} as const;

const MOST = 96;
const WIDE = 5;

export interface Events {
  add(kind: number, x: number, y: number, z: number, much?: number): void;
  /** Hands over everything since the last time. */
  read(each: (kind: number, x: number, y: number, z: number, much: number) => void): void;
}

export function createEvents(): Events {
  const list = new Float32Array(MOST * WIDE);
  let count = 0;
  return {
    add(kind, x, y, z, much = 1) {
      if (count >= MOST) return;
      const at = count * WIDE;
      list[at] = kind;
      list[at + 1] = x;
      list[at + 2] = y;
      list[at + 3] = z;
      list[at + 4] = much;
      count += 1;
    },
    read(each) {
      for (let i = 0; i < count; i += 1) each(list[i * WIDE]!, list[i * WIDE + 1]!, list[i * WIDE + 2]!, list[i * WIDE + 3]!, list[i * WIDE + 4]!);
      count = 0;
    },
  };
}
