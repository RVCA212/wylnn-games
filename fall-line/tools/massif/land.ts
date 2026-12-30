/**
 * The shape of the mountain that the slope lies on. Its ridges are drawn by hand: a summit of rock over the start, a long crest down
 * each side, and a broad face between them. Then come gullies and bands of rock, and at the edges of the slope it meets the snow there.
 */
import { step as rise, mix } from '../../src/math/numbers';
import { through } from '../../src/world/curve';
import { groundAt, type Ground } from '../../src/world/ground';
import { MASSIF, SUMMIT } from '../../src/world/massif';
import { AFTER, BEFORE, HALF } from '../../src/world/runs';
import { crests, fractal, hash, noise } from '../mountains/noise';
import { floats, parallel, task } from '../mountains/pool';

/** The land as a grid: metres between two points, and how many there are. */
export const CELL = 1.3;
export const WIDE = 1536;
export const LONG = 2048;
export const xOf = (i: number): number => (i + 0.5) * CELL - MASSIF.side;
export const yOf = (j: number): number => (j + 0.5) * CELL + MASSIF.top;

type Three = readonly [x: number, y: number, z: number];

/** The crests, from the summit down. `falls`: how steep the land goes down far from the crest. */
const CRESTS: readonly { line: readonly Three[]; falls: number }[] = [
  { falls: 0.6, line: [[8, -340, 214], [-84, -268, 142], [-168, -168, 72], [-262, -20, 26], [-360, 160, -36], [-470, 420, -132], [-556, 760, -286], [-650, 1180, -500], [-790, 1742, -800]] },
  { falls: 0.6, line: [[8, -340, 214], [98, -258, 138], [186, -146, 66], [276, 30, 6], [392, 260, -84], [486, 540, -196], [590, 880, -362], [700, 1290, -570], [820, 1742, -820]] },
  { falls: 0.7, line: [[8, -340, 214], [-120, -470, 96], [-330, -640, -60], [-560, -920, -330]] },
  { falls: 0.7, line: [[8, -340, 214], [150, -480, 70], [380, -660, -90], [640, -920, -360]] },
  { falls: 0.62, line: [[-360, 160, -36], [-560, 260, -190], [-760, 420, -420], [-998, 640, -760]] },
  { falls: 0.62, line: [[-556, 760, -286], [-720, 900, -440], [-900, 1080, -690]] },
  { falls: 0.62, line: [[392, 260, -84], [600, 330, -250], [800, 460, -480], [998, 640, -760]] },
  { falls: 0.62, line: [[590, 880, -362], [760, 980, -530], [940, 1150, -760]] },
];
/** Towers of rock on the summit: their place, their height, and how steep they are. */
const TOWERS: readonly (readonly [x: number, y: number, z: number, steep: number])[] = [
  [SUMMIT.x, SUMMIT.y, SUMMIT.z, 1.3], [-36, -334, 236, 1.35], [54, -328, 226, 1.4], [-104, -294, 186, 1.45], [-150, -262, 146, 1.4], [108, -288, 176, 1.45], [154, -244, 132, 1.45], [-4, -298, 200, 1.1],
];

/** The land before anything has worn it. */
function drawnBy(ground: Ground): (x: number, y: number) => number {
  const spot = { z: 0, gx: 0, gy: 0 };
  const { course } = ground;
  const { long } = course.plan;
  const [top, end] = [-BEFORE + 6, long + AFTER - 6];
  // Down the middle it is as high as the slope. Above the start a shoulder of snow leads up to the rocks, below the finish the woods go on.
  const middle = through([
    [-920, -330], [-640, -90], [-460, 70], [-330, 118], [-240, 98], [-180, 66], [-110, 27], [top, groundAt(ground, 0, top, spot).z],
    ...Array.from({ length: 24 }, (_, i): [number, number] => [mix(top + 40, end - 60, i / 23), groundAt(ground, course.way(mix(top + 40, end - 60, i / 23)), mix(top + 40, end - 60, i / 23), spot).z]),
    [end, groundAt(ground, 0, end, spot).z], [end + 60, groundAt(ground, 0, end, spot).z - 14], [end + 170, groundAt(ground, 0, end, spot).z - 58], [1742, -694],
  ]);
  const crest = (hand: 0 | 1): ((y: number) => number) => through(CRESTS[hand]!.line.map(([x, y]): [number, number] => [y, Math.abs(x)]));
  const [left, right] = [crest(0), crest(1)];
  return (x0, y0) => {
    const x = x0 + noise(x0 / 170, y0 / 170, 1) * 52 + noise(x0 / 52, y0 / 52, 2) * 15;
    const y = y0 + noise(x0 / 170, y0 / 170, 3) * 52 + noise(x0 / 52, y0 / 52, 4) * 15;
    const over = Math.abs(x) - (x < 0 ? left(y) : right(y));
    let high = middle(y) - 0.00011 * x * x + fractal(x / 230, y / 230, 5, 3, 0.5) * 34 - Math.max(0, over) * 0.75;
    const join = (other: number, seam: number): void => {
      const gap = other - high;
      if (gap > seam) high = other;
      else if (gap > -seam) high = mix(high, other, (gap + seam) / (2 * seam)) + (seam - Math.abs(gap)) ** 2 / (8 * seam);
    };
    for (const { line, falls } of CRESTS) {
      for (let k = 0; k + 1 < line.length; k += 1) {
        const [ax, ay, az] = line[k]!;
        const [bx, by, bz] = line[k + 1]!;
        const [dx, dy] = [bx - ax, by - ay];
        const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
        const [qx, qy] = [ax + dx * t, ay + dy * t];
        const far = Math.hypot(x - qx, y - qy);
        if (far > 640) continue;
        // Teeth along the crest: the same number all down the flank makes ribs.
        const teeth = (crests(qx / 95, qy / 95, 21, 3) - 0.4) * 34 * Math.exp(-far / 130);
        join(az + (bz - az) * t + teeth - 34 * (1 - Math.exp(-far / 62)) - far * falls, 14);
      }
    }
    for (const [tx, ty, tz, steep] of TOWERS) {
      const far = Math.hypot(x - tx, (y - ty) * 0.92);
      const angle = Math.atan2(y - ty, x - tx);
      join(tz - far * steep * (0.86 + 0.32 * noise(Math.cos(angle) * 2.2 + tx, Math.sin(angle) * 2.2 + far / 90, 31)), 3);
    }
    return high;
  };
}

/** A soft copy of a field: the mean of `reach` points to each side, `times` times. */
export function softened(field: Float32Array, reach: number, times: number): Float32Array {
  let source = field;
  for (let k = 0; k < times; k += 1) {
    for (const [step, across, count, lines] of [[1, WIDE, WIDE, LONG], [WIDE, 1, LONG, WIDE]] as const) {
      const out = floats(WIDE * LONG);
      for (let line = 0; line < lines; line += 1) {
        const start = line * across;
        const at = (i: number): number => source[start + Math.min(count - 1, Math.max(0, i)) * step]!;
        let sum = 0;
        for (let i = -reach; i <= reach; i += 1) sum += at(i);
        for (let i = 0; i < count; i += 1) {
          out[start + i * step] = sum / (2 * reach + 1);
          sum += at(i + reach + 1) - at(i - reach);
        }
      }
      source = out;
    }
  }
  return source;
}

/** Gullies that run straight down, one beside the other, with sharp ribs between them. */
const gully = task('massif gully', ({ height, out, wave, deep, seed }: { height: Float32Array; out: Float32Array; wave: number; deep: number; seed: number }, from, to) => {
  const s = Math.max(1, Math.round(wave / 5 / CELL));
  const patch = wave * 1.5;
  const turn = (Math.PI * 2 * patch) / wave;
  for (let j = from; j < to; j += 1) {
    for (let i = 0; i < WIDE; i += 1) {
      const at = j * WIDE + i;
      const base = height[at]!;
      const gx = (height[j * WIDE + Math.min(WIDE - 1, i + s)]! - height[j * WIDE + Math.max(0, i - s)]!) / (2 * s * CELL);
      const gy = (height[Math.min(LONG - 1, j + s) * WIDE + i]! - height[Math.max(0, j - s) * WIDE + i]!) / (2 * s * CELL);
      const slope = Math.hypot(gx, gy);
      const keep = rise(0.38, 0.95, slope);
      if (keep <= 0) {
        out[at] = base;
        continue;
      }
      const [sx, sy] = [(-gy / slope) * turn, (gx / slope) * turn];
      const [px, py] = [(i * CELL) / patch, (j * CELL) / patch];
      const [ix, iy] = [Math.floor(px), Math.floor(py)];
      let [c, q] = [0, 0];
      for (let b = -1; b <= 2; b += 1) {
        for (let a = -1; a <= 2; a += 1) {
          const h = hash(ix + a, iy + b, seed);
          const vx = px - ix - a - ((h & 1023) / 1023 - 0.5) * 0.9;
          const vy = py - iy - b - (((h >>> 10) & 1023) / 1023 - 0.5) * 0.9;
          const near = vx * vx + vy * vy;
          if (near > 2.2) continue;
          const weight = Math.exp(-near * 2.1) - 0.0098;
          const phase = vx * sx + vy * sy + ((h >>> 20) & 7) * 0.12;
          c += Math.cos(phase) * weight;
          q += Math.sin(phase) * weight;
        }
      }
      const wavy = Math.min(1, Math.max(-1, c / Math.max(0.12, Math.hypot(c, q))));
      const patchy = 0.5 + 0.9 * Math.min(1, Math.max(0, noise((i * CELL) / (wave * 5), (j * CELL) / (wave * 5), seed + 9) + 0.5));
      out[at] = base + (1 - 2 * Math.sqrt((1 - wavy) / 2) - 0.12) * deep * wave * keep * patchy;
    }
  }
});

/** Bands of rock across the ribs: the land goes down in steps there, a wall and a ledge and a wall. */
const bands = task('massif bands', ({ height, out }: { height: Float32Array; out: Float32Array }, from, to) => {
  const s = 7;
  for (let j = from; j < to; j += 1) {
    for (let i = 0; i < WIDE; i += 1) {
      const at = j * WIDE + i;
      const [x, y, z] = [xOf(i), yOf(j), height[at]!];
      const gx = (height[j * WIDE + Math.min(WIDE - 1, i + s)]! - height[j * WIDE + Math.max(0, i - s)]!) / (2 * s * CELL);
      const gy = (height[Math.min(LONG - 1, j + s) * WIDE + i]! - height[Math.max(0, j - s) * WIDE + i]!) / (2 * s * CELL);
      const slope = Math.hypot(gx, gy);
      const summit = rise(60, 105, z);
      // Far down the woods cover them.
      const where = noise(x / 105, y / 105, 61) + 0.6 * noise(x / 38, y / 38, 62) + (slope - 0.72) * 1.5 - 0.6 * rise(-360, -470, z);
      const strong = Math.max(summit * rise(0.5, 0.9, slope), rise(0.02, 0.3, where) * rise(0.42, 0.62, slope)) * 0.86;
      let high = z;
      for (const [tall, share] of [[13, 0.8], [4.6, 0.7]] as const) {
        const level = high / tall + noise(x / 60, y / 60, 63) * 1.1 + noise(x / 17, y / 17, 64) * 0.22;
        const [whole, part] = [Math.floor(level), level - Math.floor(level)];
        high += (whole + rise(0.38, 0.86, part) - level) * tall * share * strong;
      }
      out[at] = high;
    }
  }
});

/** Makes the land. It joins the slope: under it the sheet lies a little lower, and from its edges on it goes over into the mountain. */
export async function makeMassif(ground: Ground): Promise<Float32Array> {
  const drawn = drawnBy(ground);
  let height = floats(WIDE * LONG);
  // The large shape needs few points: the rest is worked out between them.
  const rough = 4;
  const [w, h] = [WIDE / rough + 3, LONG / rough + 3];
  const coarse = new Float32Array(w * h);
  for (let j = 0; j < h; j += 1) for (let i = 0; i < w; i += 1) coarse[j * w + i] = drawn((i - 1) * rough * CELL - MASSIF.side, (j - 1) * rough * CELL + MASSIF.top);
  for (let j = 0; j < LONG; j += 1) {
    for (let i = 0; i < WIDE; i += 1) {
      const [u, v] = [(i + 0.5) / rough + 1, (j + 0.5) / rough + 1];
      const [a, b] = [Math.floor(u), Math.floor(v)];
      const [s, t] = [u - a, v - b];
      const at = b * w + a;
      height[j * WIDE + i] = (coarse[at]! * (1 - s) + coarse[at + 1]! * s) * (1 - t) + (coarse[at + w]! * (1 - s) + coarse[at + w + 1]! * s) * t;
    }
  }
  height = softened(height, 2, 2);
  let spare = floats(WIDE * LONG);
  for (const [wave, deep, seed] of [[128, 0.085, 101], [66, 0.1, 102], [33, 0.11, 103], [17, 0.1, 104]] as const) {
    await parallel(gully, { height, out: spare, wave, deep, seed }, LONG);
    [height, spare] = [spare, height];
  }
  await parallel(bands, { height, out: spare }, LONG);
  height = spare;
  const spot = { z: 0, gx: 0, gy: 0 };
  const { long } = ground.course.plan;
  const [side, top, end] = [HALF - 3, -BEFORE + 5, long + AFTER - 5];
  const SOFT = 120;
  // How high the slope is at its two long edges, metre by metre, and the sums of that: the farther away, the smoother is what goes on.
  const edges = [-side, side].map((x) => Float64Array.from({ length: end - top + 1 }, (_, i) => groundAt(ground, x, top + i, spot).z));
  const edgeAt = (hand: number, y: number, reach: number): number => {
    const edge = edges[hand]!;
    const middle = Math.min(edge.length - 1, Math.max(0, y - top));
    // Around a place that falls as evenly as the slope does, the mean is the place itself.
    const most = Math.min(reach, middle, edge.length - 1 - middle);
    const count = Math.max(1, Math.ceil(most));
    let sum = 0;
    for (let k = -count; k <= count; k += 1) {
      const at = middle + (k * most) / count;
      const low = Math.min(edge.length - 2, Math.floor(at));
      sum += mix(edge[low]!, edge[low + 1]!, at - low);
    }
    return sum / (2 * count + 1);
  };
  for (let j = 0; j < LONG; j += 1) {
    for (let i = 0; i < WIDE; i += 1) {
      const [x, y] = [xOf(i), yOf(j)];
      const [dx, dy] = [Math.abs(x) - side, Math.max(top - y, y - end)];
      if (dx > SOFT || dy > SOFT) continue;
      const [ex, ey] = [Math.min(side, Math.max(-side, x)), Math.min(end, Math.max(top, y))];
      groundAt(ground, ex, ey, spot);
      const out = Math.hypot(Math.max(0, dx), Math.max(0, dy));
      const at = j * WIDE + i;
      // The snow of the slope goes on as it leaves it, and loses itself in the mountain.
      const on = (dx > 0 ? edgeAt(x < 0 ? 0 : 1, y, Math.min(34, out * 0.8)) : spot.z) + spot.gy * (y - ey) * Math.exp(-out / 30);
      height[at] = out > 0 ? mix(on, height[at]!, rise(0, SOFT, out)) : spot.z;
    }
  }
  return height;
}
