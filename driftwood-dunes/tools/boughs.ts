/**
 * Paints the picture of the leaves, see `make-trees.mjs`. The left half is a bough of a pine, from the trunk at the
 * left to its tip at the right. The right half is a clump of cypress. It is not a colour picture:
 *
 *   red     how light the leaf is, with 128 for "as usual"
 *   green   how young it is: the tips are lighter and yellower
 *   blue    1 where there is a leaf, 0 where one sees through
 */
export const BOUGH_SIZE = 512;
/** It is painted this many times as fine. */
const FINE = 3;
const WIDE = BOUGH_SIZE * FINE;

function dice(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Sheet {
  tone: Float32Array;
  young: Float32Array;
  cover: Float32Array;
}

const newSheet = (): Sheet => ({ tone: new Float32Array(WIDE * WIDE), young: new Float32Array(WIDE * WIDE), cover: new Float32Array(WIDE * WIDE) });

/** A needle or a twig: a stroke that gets thinner to its end. Later ones lie on top. */
function stroke(sheet: Sheet, x: number, y: number, way: number, long: number, thick: number, tone: number, young: number): void {
  const steps = Math.ceil(long * WIDE);
  for (let s = 0; s <= steps; s += 1) {
    const t = s / steps;
    const [cx, cy] = [(x + Math.cos(way) * long * t) * WIDE, (y + Math.sin(way) * long * t) * WIDE];
    const r = Math.max(0.7, thick * WIDE * (1 - 0.65 * t));
    for (let q = Math.ceil(cy - r); q <= cy + r; q += 1) {
      for (let p = Math.ceil(cx - r); p <= cx + r; p += 1) {
        if (p < 0 || q < 0 || p >= WIDE || q >= WIDE || (p - cx) ** 2 + (q - cy) ** 2 > r * r) continue;
        const i = q * WIDE + p;
        sheet.tone[i] = tone * (0.86 + 0.28 * t);
        sheet.young[i] = young * t;
        sheet.cover[i] = 1;
      }
    }
  }
}

function pineBough(): Sheet {
  const sheet = newSheet();
  const roll = dice(21);
  const twig = (x: number, y: number, way: number, long: number, tip: number): void => {
    stroke(sheet, x, y, way, long, 0.0035, 0.26, 0);
    for (let d = 0; d < long; d += 0.0036) {
      for (const hand of [-1, 1]) {
        const lean = hand * (0.62 + (roll() - 0.5) * 0.5);
        const needle = (0.03 + roll() * 0.016) * (1 - 0.35 * (d / long));
        stroke(sheet, x + Math.cos(way) * d, y + Math.sin(way) * d, way + lean, needle, 0.0019, 0.36 + roll() * 0.3, tip * (d / long) ** 2);
      }
    }
  };
  // From the trunk to the tip, so that the young twigs lie over the old ones.
  for (let t = 0.03; t < 0.95; t += 0.062) {
    for (const hand of [-1, 1]) {
      const long = 0.66 * (1 - t) ** 0.75 * Math.min(1, 0.5 + t * 2.2) * (0.82 + roll() * 0.3);
      const way = hand * (0.95 - t * 0.25 + (roll() - 0.5) * 0.22);
      const room = Math.min(long, 0.455 / Math.abs(Math.sin(way)));
      for (let d = 0.07; d < room - 0.05; d += 0.07) {
        for (const side of [-1, 1]) twig(t + Math.cos(way) * d, 0.5 + Math.sin(way) * d, way + side * (0.62 + roll() * 0.2), (room - d) * 0.3 + 0.02, 0.6);
      }
      twig(t, 0.5, way, room, 1);
    }
  }
  twig(0, 0.5, 0, 0.95, 1);
  stroke(sheet, 0, 0.5, 0, 0.8, 0.008, 0.22, 0);
  return sheet;
}

function cypressClump(): Sheet {
  const sheet = newSheet();
  const roll = dice(34);
  const tufts = Array.from({ length: 210 }, () => {
    const angle = roll() * Math.PI * 2;
    const far = Math.sqrt(roll()) * 0.37;
    return { angle, far, high: roll() * 0.7 + (0.37 - far) };
  }).sort((a, b) => a.high - b.high);
  tufts.forEach(({ angle, far }, k) => {
    const [x, y] = [0.5 + Math.cos(angle) * far, 0.5 + Math.sin(angle) * far];
    const over = k / tufts.length;
    const lean = angle + (roll() - 0.5) * 1.1;
    for (let i = 0; i < 46; i += 1) {
      const way = lean + (roll() - 0.5) * 2.1;
      const out = roll() * 0.045;
      stroke(sheet, x + Math.cos(way) * out, y + Math.sin(way) * out, way + (roll() - 0.5) * 0.7, 0.018 + roll() * 0.026, 0.0034, 0.26 + 0.3 * over + roll() * 0.16, 0.35 + 0.65 * over);
    }
  });
  return sheet;
}

/** Makes it small, and gives the empty places the colour of the leaves beside them, so that no dark rim shows. */
function shrink({ tone, young, cover }: Sheet): { tone: Float32Array; young: Float32Array; cover: Float32Array } {
  const n = BOUGH_SIZE;
  const small = { tone: new Float32Array(n * n), young: new Float32Array(n * n), cover: new Float32Array(n * n) };
  for (let y = 0; y < WIDE; y += 1) {
    for (let x = 0; x < WIDE; x += 1) {
      const [from, to] = [y * WIDE + x, Math.floor(y / FINE) * n + Math.floor(x / FINE)];
      small.tone[to]! += tone[from]!;
      small.young[to]! += young[from]!;
      small.cover[to]! += cover[from]!;
    }
  }
  let known = small.cover.map((count) => (count > 0 ? 1 : 0));
  for (let i = 0; i < n * n; i += 1) {
    if (!known[i]) continue;
    small.tone[i]! /= small.cover[i]!;
    small.young[i]! /= small.cover[i]!;
    small.cover[i]! /= FINE * FINE;
  }
  for (let round = 0; round < 40; round += 1) {
    const next = known.slice();
    for (let y = 0; y < n; y += 1) {
      for (let x = 0; x < n; x += 1) {
        const i = y * n + x;
        if (known[i]) continue;
        const near = [x > 0 ? i - 1 : i, x < n - 1 ? i + 1 : i, y > 0 ? i - n : i, y < n - 1 ? i + n : i].filter((k) => known[k]);
        if (!near.length) continue;
        small.tone[i] = near.reduce((sum, k) => sum + small.tone[k]!, 0) / near.length;
        small.young[i] = near.reduce((sum, k) => sum + small.young[k]!, 0) / near.length;
        next[i] = 1;
      }
    }
    known = next;
  }
  for (let i = 0; i < n * n; i += 1) if (!known[i]) small.tone[i] = 0.5;
  return small;
}

export function paintBoughs(): Uint8Array {
  const n = BOUGH_SIZE;
  const out = new Uint8Array(n * 2 * n * 3);
  [pineBough(), cypressClump()].map(shrink).forEach(({ tone, young, cover }, half) => {
    for (let y = 0; y < n; y += 1) {
      for (let x = 0; x < n; x += 1) {
        const to = (y * n * 2 + half * n + x) * 3;
        [tone, young, cover].forEach((list, c) => (out[to + c] = Math.round(Math.min(1, Math.max(0, list[y * n + x]!)) * 255)));
      }
    }
  });
  return out;
}
