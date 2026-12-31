/**
 * The mountains round the runs, as a grid of heights: ridges drawn by hand, worn down by water, and cut by
 * finer and finer gullies. The racer is at (0, 0, 0) and looks along +y; x is to the right, heights in metres.
 */
import { clamp, crests, fractal, hash, mix, noise, step } from './noise';
import { floats, parallel, task } from './pool';

export const WIDE = 16384;
/** How far the grid goes behind the racer. */
export const SOUTH = 5120;
/** The bottom of the valley. */
export const FLOOR = -1050;

export interface Grid {
  n: number;
  height: Float32Array;
}

/** A point on the map: degrees to the right of straight ahead, kilometres away, metres above the racer. */
type Spot = readonly [angle: number, far: number, height: number];

/**
 * The summits, from the left to the right, and the long spurs that come down from them towards the valley. Two great ones stand ahead,
 * and between them only low tops look out of the clouds; to the sides, and most of all at the right, they come nearer and stand higher.
 */
const CHAIN: Spot[] = [
  [-112, 4.9, 700], [-98, 4.9, 900], [-84, 5.3, 640], [-71, 5.4, 920], [-59, 6.0, 520], [-47, 6.4, 740], [-36, 7.2, 330], [-26, 7.6, 430], [-17, 7.4, 360], [-7, 7.8, 420],
  [3, 7.6, 380], [11, 7.9, 300], [18, 7.8, 420], [26, 7.1, 460], [34, 6.6, 560], [42, 5.9, 980], [51, 5.6, 700], [62, 5.2, 1120], [75, 5.0, 800], [89, 4.7, 1000], [103, 4.9, 700],
];
const FAR_CHAIN: Spot[] = [
  [-52, 10.4, 900], [-41, 10.6, 640], [-30, 10.5, 860], [-20, 10.6, 560], [-11, 10.5, 700], [-1, 10.4, 640], [5, 10.6, 860], [12, 10.5, 620], [21, 10.6, 900], [36, 10.4, 1200], [50, 10.6, 900],
];
/** The two great ones ahead: broad and white, with long shoulders to both sides. */
const GREAT: Spot[] = [[-6, 6.9, 1130], [14, 7.3, 1010]];
/** Low tops that only just look out of the clouds, before the first of them. */
const ISLANDS: Spot[] = [[-14, 5.0, -150], [-9.5, 4.8, 30], [-6, 4.6, 80], [-2, 4.8, 0], [2, 5.1, -150]];
/** Behind the racer: their own mountain hides most of that, see `tools/massif`, but from over the valley one sees low peaks to both sides of it. */
const BACK_CHAIN: Spot[] = [
  [112, 5.2, 620], [122, 5.0, 300], [131, 5.1, 420], [140, 4.9, 210], [149, 4.8, 390], [158, 4.75, 230], [167, 4.7, 330], [177, 4.7, 200], [187, 4.7, 360], [197, 4.75, 240], [206, 4.8, 450], [215, 4.9, 260], [224, 5.0, 380], [234, 5.2, 520], [248, 4.9, 780],
];

interface Ridge {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  /** How fast the ground falls away from the ridge: the distance over which it loses two thirds of the way down. */
  soft: number;
  jag: number;
}

const place = ([angle, far, height]: Spot): [number, number, number] => [Math.sin((angle * Math.PI) / 180) * far * 1000, Math.cos((angle * Math.PI) / 180) * far * 1000, height];

function ridges(): Ridge[] {
  const all: Ridge[] = [];
  const add = (from: Spot, to: Spot, soft: number, jag: number): void => {
    const [ax, ay, az] = place(from);
    const [bx, by, bz] = place(to);
    all.push({ ax, ay, az, bx, by, bz, soft, jag });
  };
  const chain = (spots: Spot[], soft: number, jag: number, drop: number): void => {
    for (let i = 0; i + 1 < spots.length; i += 1) {
      const a = spots[i]!;
      const b = spots[i + 1]!;
      const shift = ((hash(i, 3, 11) % 100) / 100 - 0.5) * 0.5;
      const saddle: Spot = [(a[0] + b[0]) / 2 + shift * 3, (a[1] + b[1]) / 2 + shift * 0.5, Math.min(a[2], b[2]) - drop * (0.6 + (hash(i, 5, 11) % 100) / 120)];
      add(a, saddle, soft, jag);
      add(saddle, b, soft, jag);
    }
  };
  chain(CHAIN, 1250, 0.7, 200);
  chain(FAR_CHAIN, 1500, 0.5, 220);
  chain(ISLANDS, 620, 0.5, 60);
  chain(BACK_CHAIN, 760, 0.7, 170);
  for (const peak of GREAT) {
    const [angle, far, high] = peak;
    for (const [side, away, share] of [[-8.5, 1.02, 0.6], [7.5, 1.05, 0.5], [-3.6, 0.8, 0.3], [4.2, 0.78, 0.22], [1, 1.25, 0.4]] as const) {
      const half: Spot = [angle + side * 0.45, far * (1 + (away - 1) * 0.5), high * (0.52 + share * 0.4)];
      add(peak, half, 2500, 0.2);
      add(half, [angle + side, far * away, high * share * 0.5], 2100, 0.4);
    }
  }
  CHAIN.forEach((peak, i) => {
    const [angle, far, height] = peak;
    const lean = ((hash(i, 9, 5) % 100) / 100 - 0.5) * 9;
    // Towards the racer.
    const a: Spot = [angle + lean * 0.35, far * 0.86, height * 0.5 + 40];
    const b: Spot = [angle + lean, far * 0.7, height * 0.12 - 330];
    const c: Spot = [angle + lean * 1.5, Math.min(far * 0.55, 2.55), -900];
    add(peak, a, 800, 1);
    add(a, b, 760, 0.8);
    add(b, c, 700, 0.5);
    // And away from them.
    add(peak, [angle - lean * 0.4, far * 1.22, height * 0.45], 900, 0.6);
    add([angle - lean * 0.4, far * 1.22, height * 0.45], [angle - lean, far * 1.5, -350], 1000, 0.4);
  });
  return all;
}

const RIDGES = ridges();

/** The land before the water came. */
function drawn(x: number, y: number): number {
  const px = x + noise(x / 1500, y / 1500, 1) * 420 + noise(x / 420, y / 420, 2) * 110;
  const py = y + noise(x / 1500, y / 1500, 3) * 420 + noise(x / 420, y / 420, 4) * 110;
  let top = FLOOR + 60 * noise(x / 900, y / 900, 5) + clamp((Math.hypot(x, y) - 6500) * 0.05, 0, 300);
  for (const r of RIDGES) {
    const dx = r.bx - r.ax;
    const dy = r.by - r.ay;
    const t = clamp(((px - r.ax) * dx + (py - r.ay) * dy) / (dx * dx + dy * dy), 0, 1);
    const qx = r.ax + dx * t;
    const qy = r.ay + dy * t;
    const d = Math.hypot(px - qx, py - qy);
    if (d > r.soft * 4) continue;
    // Needles along the crest. The same number for all places beside a point of the ridge makes ribs down its flanks.
    const needles = (crests(qx / 620, qy / 620, 21, 3) - 0.42) * 420 * r.jag * Math.exp(-d / 700);
    const height = r.az + (r.bz - r.az) * t + needles;
    const high = height - (height - FLOOR + 260) * (1 - Math.exp(-d / r.soft)) - d * 0.05;
    // The higher one wins, with a soft seam.
    const gap = high - top;
    const seam = 46;
    if (gap > seam) top = high;
    else if (gap > -seam) top = mix(top, high, (gap + seam) / (2 * seam)) + ((seam - Math.abs(gap)) ** 2 / (4 * seam)) * 0.5;
  }
  return top;
}

const draw = task('draw', ({ n, out }: { n: number; out: Float32Array }, from, to) => {
  const cell = WIDE / n;
  for (let j = from; j < to; j += 1) for (let i = 0; i < n; i += 1) out[j * n + i] = drawn((i + 0.5) * cell - WIDE / 2, (j + 0.5) * cell - SOUTH) + noise(i / 2.3, j / 2.3, 77) * 6;
});

/** Water runs down the land for a long time: it finds its ways from the lowest point upwards, and digs where much of it comes together. */
function wear(grid: Grid, rounds: number, dig: number, lift: Float32Array): void {
  const { n, height } = grid;
  const cell = WIDE / n;
  const count = n * n;
  const heapKey = new Float32Array(count + 1);
  const heapAt = new Int32Array(count + 1);
  const order = new Int32Array(count);
  const to = new Int32Array(count);
  const area = new Float32Array(count);
  const seen = new Uint8Array(count);
  const hard = new Float32Array(count);
  for (let j = 0; j < n; j += 1) {
    for (let i = 0; i < n; i += 1) hard[j * n + i] = noise((i * cell) / 640, (j * cell) / 640, 31) + 0.6 * noise((i * cell) / 190, (j * cell) / 190, 32);
  }
  const DX = [1, -1, 0, 0, 1, 1, -1, -1];
  const DY = [0, 0, 1, -1, 1, -1, 1, -1];
  for (let round = 0; round < rounds; round += 1) {
    let size = 0;
    const push = (key: number, at: number): void => {
      let k = size;
      size += 1;
      while (k > 0) {
        const up = (k - 1) >> 1;
        if (heapKey[up]! <= key) break;
        heapKey[k] = heapKey[up]!;
        heapAt[k] = heapAt[up]!;
        k = up;
      }
      heapKey[k] = key;
      heapAt[k] = at;
    };
    seen.fill(0);
    for (let k = 0; k < count; k += 1) {
      const i = k % n;
      const j = (k / n) | 0;
      if (i === 0 || j === 0 || i === n - 1 || j === n - 1 || height[k]! < FLOOR + 25) {
        seen[k] = 1;
        to[k] = -1;
        push(height[k]!, k);
      }
    }
    let done = 0;
    while (size > 0) {
      const level = heapKey[0]!;
      const at = heapAt[0]!;
      size -= 1;
      if (size > 0) {
        const key = heapKey[size]!;
        const last = heapAt[size]!;
        let k = 0;
        for (;;) {
          let down = 2 * k + 1;
          if (down >= size) break;
          if (down + 1 < size && heapKey[down + 1]! < heapKey[down]!) down += 1;
          if (heapKey[down]! >= key) break;
          heapKey[k] = heapKey[down]!;
          heapAt[k] = heapAt[down]!;
          k = down;
        }
        heapKey[k] = key;
        heapAt[k] = last;
      }
      order[done] = at;
      done += 1;
      const i = at % n;
      const j = (at / n) | 0;
      if (to[at] !== -1) {
        // The steepest way down, if there is one: else the way by which the water got here.
        let best = 0;
        for (let k = 0; k < 8; k += 1) {
          const other = (j + DY[k]!) * n + i + DX[k]!;
          const fall = (height[at]! - height[other]!) / (k < 4 ? 1 : Math.SQRT2);
          if (fall > best && seen[other] === 2) {
            best = fall;
            to[at] = other;
          }
        }
      }
      seen[at] = 2;
      for (let k = 0; k < 8; k += 1) {
        const x = i + DX[k]!;
        const y = j + DY[k]!;
        if (x < 0 || y < 0 || x >= n || y >= n) continue;
        const other = y * n + x;
        if (seen[other]) continue;
        seen[other] = 1;
        to[other] = at;
        push(Math.max(height[other]!, level + 0.02), other);
      }
    }
    area.fill(cell * cell);
    for (let k = count - 1; k >= 0; k -= 1) {
      const at = order[k]!;
      if (to[at]! >= 0) area[to[at]!]! += area[at]!;
    }
    for (let k = 0; k < count; k += 1) {
      const at = order[k]!;
      const down = to[at]!;
      if (down < 0) continue;
      const straight = Math.abs(at - down) === 1 || Math.abs(at - down) === n;
      const far = straight ? cell : cell * Math.SQRT2;
      const f = (dig * Math.sqrt(area[at]!)) / far;
      let high = (height[at]! + lift[at]! + f * height[down]!) / (1 + f);
      // No wall is steeper than its rock allows. High up the rock is hard, below lie rubble and woods.
      const firm = step(-500, 500, high);
      const steep = mix(0.85, 1.75, firm) + hard[at]! * mix(0.25, 1.1, firm);
      high = Math.min(high, height[down]! + Math.max(0.5, steep) * far);
      height[at] = high;
    }
  }
}

/** A value of the grid between its points, smooth in height and slope. */
export function smooth(field: Float32Array, n: number, u: number, v: number): number {
  const x = clamp(u, 1, n - 2.001);
  const y = clamp(v, 1, n - 2.001);
  const i = x | 0;
  const j = y | 0;
  const a = x - i;
  const b = y - j;
  const a2 = a * a;
  const a3 = a2 * a;
  const wx0 = -0.5 * a3 + a2 - 0.5 * a;
  const wx1 = 1.5 * a3 - 2.5 * a2 + 1;
  const wx2 = -1.5 * a3 + 2 * a2 + 0.5 * a;
  const wx3 = 0.5 * a3 - 0.5 * a2;
  const b2 = b * b;
  const b3 = b2 * b;
  let sum = 0;
  for (let k = 0; k < 4; k += 1) {
    const row = (j - 1 + k) * n + i - 1;
    const line = field[row]! * wx0 + field[row + 1]! * wx1 + field[row + 2]! * wx2 + field[row + 3]! * wx3;
    sum += line * (k === 0 ? -0.5 * b3 + b2 - 0.5 * b : k === 1 ? 1.5 * b3 - 2.5 * b2 + 1 : k === 2 ? -1.5 * b3 + 2 * b2 + 0.5 * b : 0.5 * b3 - 0.5 * b2);
  }
  return sum;
}

const grow = task('grow', ({ field, n, out, m }: { field: Float32Array; n: number; out: Float32Array; m: number }, from, to) => {
  for (let j = from; j < to; j += 1) for (let i = 0; i < m; i += 1) out[j * m + i] = smooth(field, n, ((i + 0.5) * n) / m - 0.5, ((j + 0.5) * n) / m - 0.5);
});

/** The same field with more, or fewer, points. */
export async function resized(field: Float32Array, n: number, m: number): Promise<Float32Array> {
  const out = floats(m * m);
  await parallel(grow, { field, n, out, m }, m);
  return out;
}

const blurAcross = task('blurAcross', ({ field, n, out, reach }: { field: Float32Array; n: number; out: Float32Array; reach: number }, from, to) => {
  // The result is turned by a quarter, so that a second time does the other way.
  for (let j = from; j < to; j += 1) {
    let sum = 0;
    for (let i = -reach; i <= reach; i += 1) sum += field[j * n + clamp(i, 0, n - 1)]!;
    for (let i = 0; i < n; i += 1) {
      out[i * n + j] = sum / (2 * reach + 1);
      sum += field[j * n + Math.min(n - 1, i + reach + 1)]! - field[j * n + Math.max(0, i - reach)]!;
    }
  }
});

/** A soft copy of a field. `reach` is in cells. */
export async function blurred(field: Float32Array, n: number, reach: number, times = 2): Promise<Float32Array> {
  let a = floats(n * n);
  let b = floats(n * n);
  let source = field;
  for (let k = 0; k < times; k += 1) {
    await parallel(blurAcross, { field: source, n, out: a, reach }, n);
    await parallel(blurAcross, { field: a, n, out: b, reach }, n);
    source = b;
    const spare = a === field ? floats(n * n) : a;
    if (k + 1 < times) {
      const next = floats(n * n);
      a = spare;
      b = next;
    }
  }
  return source;
}

const settle = task('settle', ({ height, want, have, out, n }: { height: Float32Array; want: Float32Array; have: Float32Array; out: Float32Array; n: number }, from, to) => {
  for (let k = from * n; k < to * n; k += 1) out[k] = height[k]! + (want[k]! - have[k]!) * 0.9;
});

/** Gullies that run straight down the slope, one beside the other, with sharp ribs between them. */
const gully = task(
  'gully',
  ({ height, out, n, wave, deep, seed }: { height: Float32Array; out: Float32Array; n: number; wave: number; deep: number; seed: number }, from, to) => {
    const cell = WIDE / n;
    const s = Math.max(1, Math.round(wave / 5 / cell));
    const patch = wave * 1.5;
    const turn = (Math.PI * 2 * patch) / wave;
    for (let j = from; j < to; j += 1) {
      for (let i = 0; i < n; i += 1) {
        const at = j * n + i;
        const base = height[at]!;
        const l = height[j * n + Math.max(0, i - s)]!;
        const r = height[j * n + Math.min(n - 1, i + s)]!;
        const d = height[Math.max(0, j - s) * n + i]!;
        const u = height[Math.min(n - 1, j + s) * n + i]!;
        const gx = (r - l) / (2 * s * cell);
        const gy = (u - d) / (2 * s * cell);
        const slope = Math.hypot(gx, gy);
        if (slope < 0.25) {
          out[at] = base;
          continue;
        }
        const sx = (-gy / slope) * turn;
        const sy = (gx / slope) * turn;
        const px = (i * cell) / patch;
        const py = (j * cell) / patch;
        const ix = Math.floor(px);
        const iy = Math.floor(py);
        let c = 0;
        let q = 0;
        for (let b = -1; b <= 2; b += 1) {
          for (let a = -1; a <= 2; a += 1) {
            const h = hash(ix + a, iy + b, seed);
            const vx = px - ix - a - ((h & 1023) / 1023 - 0.5) * 0.9;
            const vy = py - iy - b - (((h >>> 10) & 1023) / 1023 - 0.5) * 0.9;
            const near = vx * vx + vy * vy;
            if (near > 2.2) continue;
            const w = Math.exp(-near * 2.1) - 0.0098;
            const phase = vx * sx + vy * sy + ((h >>> 20) & 7) * 0.12;
            c += Math.cos(phase) * w;
            q += Math.sin(phase) * w;
          }
        }
        const size = Math.max(0.12, Math.hypot(c, q));
        const wavy = clamp(c / size, -1, 1);
        // A sharp rib on top, a round bottom.
        const shape = 1 - 2 * Math.sqrt((1 - wavy) / 2);
        const keep = step(0.3, 0.95, slope) * mix(0.45, 1, step(-700, 100, base));
        const patchy = 0.55 + 0.9 * clamp(noise((i * cell) / (wave * 5), (j * cell) / (wave * 5), seed + 9) + 0.5, 0, 1);
        out[at] = base + (shape - 0.12) * deep * wave * keep * patchy;
      }
    }
  },
);

/** Makes the land. `fine` is the number of cells to a side, a power of two. */
export async function makeLand(fine: number, say: (text: string) => void): Promise<Grid> {
  let n = 512;
  const first = floats(n * n);
  await parallel(draw, { n, out: first }, n);
  say('drawn');
  let grid: Grid = { n, height: new Float32Array(first) };
  // The land rises while the water digs, most under the summits.
  const lift = (field: Float32Array, size: number, most: number): Float32Array => {
    const out = new Float32Array(size * size);
    for (let k = 0; k < out.length; k += 1) out[k] = most * step(FLOOR, 1500, field[k]!);
    return out;
  };
  wear(grid, 70, 0.011, lift(first, n, 2.2));
  say('worn, coarse');
  n = 1024;
  const second = await resized(shared(grid.height), 512, n);
  grid = { n, height: new Float32Array(second) };
  wear(grid, 16, 0.009, lift(second, n, 1.6));
  say('worn, finer');
  // Water changes the large shapes as well. They go back to where they were drawn.
  const want = await blurred(await resized(first, 512, n), n, 30);
  const have = await blurred(shared(grid.height), n, 30);
  const settled = floats(n * n);
  await parallel(settle, { height: shared(grid.height), want, have, out: settled, n }, n);
  let height = await resized(settled, n, fine);
  n = fine;
  let spare = floats(n * n);
  for (const [wave, deep, seed] of [[420, 0.1, 101], [210, 0.12, 102], [105, 0.13, 103], [54, 0.13, 104], [27, 0.12, 105]] as const) {
    if (wave < (WIDE / n) * 4) break;
    await parallel(gully, { height, out: spare, n, wave, deep, seed }, n);
    [height, spare] = [spare, height];
    say(`gullies of ${wave} m`);
  }
  return { n, height };
}

export function shared(field: Float32Array): Float32Array {
  if (field.buffer instanceof SharedArrayBuffer) return field;
  const out = floats(field.length);
  out.set(field);
  return out;
}
