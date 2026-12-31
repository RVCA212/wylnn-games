/**
 * Paints the trees, see `tools/bake-trees.mjs`. A tree in the game is one card that turns to the eye. Its picture
 * does not hold colors but how much light gets where, from three sides, so that the same trees fit into every mood:
 *
 *   left half    red: sun from the right, green: sun from the left, blue: sun from behind the eye
 *   right half   red: open sky, green: snow, blue: 1 where there is tree
 */
import { grow, TREES, type Tufts } from './grow';

export const CELL_WIDE = 432;
export const CELL_HIGH = 1024;
export const WIDE = 2592;
/** The part of a tree's height that lies below the snow, and the air over its tip. */
export const FOOT = 0.012;
export const HEAD = 0.012;
/** The sun of the pictures is this high, in degrees. */
const SUN = 26;

type Way = readonly [number, number, number];

/** How deep the light gets into the tree from one direction: for each tuft 0 to 1. */
function reach({ count, place }: Tufts, way: Way, size: number, sums: Float32Array, weight: number): void {
  const flat = Math.hypot(way[0], way[1]);
  const [ux, uy]: [number, number] = flat > 1e-3 ? [-way[1] / flat, way[0] / flat] : [1, 0];
  const v: Way = [-way[2] * uy, way[2] * ux, way[0] * uy - way[1] * ux].map((n) => -n) as unknown as Way;
  const depth = new Float32Array(size * size).fill(-9);
  const scale = size / 1.24;
  const at = (i: number): [number, number, number] => {
    const [x, y, z] = [place[i * 4]!, place[i * 4 + 1]!, place[i * 4 + 2]! - 0.5];
    return [(x * ux + y * uy) * scale + size / 2, (x * v[0] + y * v[1] + z * v[2]) * scale + size / 2, x * way[0] + y * way[1] + z * way[2]];
  };
  for (let i = 0; i < count; i += 1) {
    const [a, b, d] = at(i);
    const r = Math.max(0.6, place[i * 4 + 3]! * scale * 0.92);
    for (let q = Math.ceil(b - r); q <= b + r; q += 1) {
      for (let p = Math.ceil(a - r); p <= a + r; p += 1) {
        if (p < 0 || q < 0 || p >= size || q >= size || (p - a) ** 2 + (q - b) ** 2 > r * r) continue;
        const here = q * size + p;
        if (d > depth[here]!) depth[here] = d;
      }
    }
  }
  for (let i = 0; i < count; i += 1) {
    const [a, b, d] = at(i);
    const own = place[i * 4 + 3]!;
    let open = 0;
    let n = 0;
    const r = Math.max(1, own * scale * 0.8);
    for (let k = 0; k < 9; k += 1) {
      const p = Math.round(a + Math.cos(k * 2.4) * r * Math.sqrt(k / 9));
      const q = Math.round(b + Math.sin(k * 2.4) * r * Math.sqrt(k / 9));
      if (p < 0 || q < 0 || p >= size || q >= size) continue;
      n += 1;
      const over = depth[q * size + p]! - d;
      // The tufts let a little light through: how much lies over this one counts.
      open += over < own * 1.6 ? 1 : over < 0.02 ? 0.12 : 0;
    }
    sums[i] = sums[i]! + (n ? open / n : 1) * weight;
  }
}

function paintTree(tufts: Tufts): { channels: Float32Array[]; wide: number; high: number } {
  const { count, place, normal, stuff } = tufts;
  const high = Math.sin((SUN * Math.PI) / 180);
  const flat = Math.cos((SUN * Math.PI) / 180);
  // The eye looks along +y, the right is +x.
  const suns: Way[] = [[flat, -0.1, high], [-flat, -0.1, high], [0.12, -flat, high]];
  const visible = suns.map((way) => {
    const sums = new Float32Array(count);
    for (const [a, b] of [[0, 0], [0.018, 0.01], [-0.015, 0.012]] as const) {
      const l = 1 / Math.hypot(way[0] + a, way[1] - a, way[2] + b);
      reach(tufts, [(way[0] + a) * l, (way[1] - a) * l, (way[2] + b) * l], 1400, sums, 1 / 3);
    }
    return sums;
  });
  const sky = new Float32Array(count);
  const rays: { way: Way; weight: number }[] = [];
  for (let k = 0; k < 44; k += 1) {
    const z = 0.06 + (0.94 * (k + 0.5)) / 44;
    const angle = k * 2.399963;
    const r = Math.sqrt(1 - z * z);
    rays.push({ way: [Math.cos(angle) * r, Math.sin(angle) * r, z], weight: 0.35 + 0.65 * z });
  }
  const whole = rays.reduce((sum, { weight }) => sum + weight, 0);
  for (const { way, weight } of rays) reach(tufts, way, 900, sky, weight / whole);

  // ---- The picture, three times as fine as it will be.
  const fine = 3;
  const [w, h] = [CELL_WIDE * fine, CELL_HIGH * fine];
  const scale = h / (1 + FOOT + HEAD);
  const depth = new Float32Array(w * h).fill(9);
  const layers = Array.from({ length: 6 }, () => new Float32Array(w * h));
  for (let i = 0; i < count; i += 1) {
    const [x, y, z, r0] = [place[i * 4]!, place[i * 4 + 1]!, place[i * 4 + 2]!, place[i * 4 + 3]!];
    const [nx, ny, nz] = [normal[i * 3]!, normal[i * 3 + 1]!, normal[i * 3 + 2]!];
    const what = stuff[i]!;
    const a = x * scale + w / 2;
    const b = h - (z + FOOT) * scale;
    const r = Math.max(1, r0 * scale);
    // Needles are not round: a tuft is a small star of strokes.
    const spin = (i * 2.399) % Math.PI;
    for (let q = Math.ceil(b - r); q <= b + r; q += 1) {
      for (let p = Math.ceil(a - r); p <= a + r; p += 1) {
        if (p < 0 || q < 0 || p >= w || q >= h) continue;
        const dx = (p - a) / r;
        const dy = (q - b) / r;
        const far = dx * dx + dy * dy;
        if (far > 1) continue;
        if (what === 0 && Math.cos((Math.atan2(dy, dx) + spin) * 5) < 1.5 * Math.sqrt(far) - 0.85) continue;
        const bulge = Math.sqrt(1 - far);
        const d = y - bulge * r0;
        const here = q * w + p;
        if (d >= depth[here]!) continue;
        depth[here] = d;
        // The tuft is a little ball that leans the way it grows.
        const soft = what === 1 ? 0.75 : 0.42;
        const m: Way = [nx + dx * soft, ny - bulge * soft, nz - dy * soft];
        const l = 1 / Math.hypot(...m);
        suns.forEach((way, s) => {
          const facing = (m[0] * way[0] + m[1] * way[1] + m[2] * way[2]) * l;
          const light = what === 1 ? Math.max(0, facing * 0.86 + 0.14) : Math.max(0, facing * 0.62 + 0.38);
          layers[s]![here] = light * visible[s]![i]!;
        });
        const up = m[2] * l;
        layers[3]![here] = sky[i]! * (0.62 + 0.38 * up);
        layers[4]![here] = what === 1 ? 1 : what === 2 ? 0.12 : 0;
        layers[5]![here] = 1;
      }
    }
  }
  // ---- Down to its size.
  const channels = layers.map(() => new Float32Array(CELL_WIDE * CELL_HIGH));
  for (let j = 0; j < CELL_HIGH; j += 1) {
    for (let i = 0; i < CELL_WIDE; i += 1) {
      let cover = 0;
      const sums = [0, 0, 0, 0, 0];
      for (let q = 0; q < fine; q += 1) {
        for (let p = 0; p < fine; p += 1) {
          const from = (j * fine + q) * w + i * fine + p;
          if (!layers[5]![from]) continue;
          cover += 1;
          for (let c = 0; c < 5; c += 1) sums[c]! += layers[c]![from]!;
        }
      }
      const to = j * CELL_WIDE + i;
      for (let c = 0; c < 5; c += 1) channels[c]![to] = cover ? sums[c]! / cover : -1;
      channels[5]![to] = cover / (fine * fine);
    }
  }
  spread(channels, CELL_WIDE, CELL_HIGH);
  return { channels, wide: CELL_WIDE, high: CELL_HIGH };
}

/** Gives the empty places the light of the tree next to them, so that no dark rim shows when the picture is drawn small. */
function spread(channels: Float32Array[], w: number, h: number): void {
  const known = Uint8Array.from(channels[5]!, (cover) => (cover > 0 ? 1 : 0));
  let open: number[] = [];
  for (let i = 0; i < w * h; i += 1) if (!known[i]) open.push(i);
  const values = [0, 0, 0, 0, 0];
  while (open.length) {
    const left: number[] = [];
    const found: number[] = [];
    for (const here of open) {
      const x = here % w;
      let n = 0;
      values.fill(0);
      for (let q = -1; q <= 1; q += 1) {
        for (let p = -1; p <= 1; p += 1) {
          const from = here + q * w + p;
          if (x + p < 0 || x + p >= w || from < 0 || from >= w * h || !known[from]) continue;
          n += 1;
          for (let c = 0; c < 5; c += 1) values[c]! += channels[c]![from]!;
        }
      }
      if (!n) {
        left.push(here);
        continue;
      }
      for (let c = 0; c < 5; c += 1) channels[c]![here] = values[c]! / n;
      found.push(here);
    }
    if (!found.length) break;
    for (const here of found) known[here] = 1;
    open = left;
  }
}

export function bakeTrees(say: (text: string) => void): { pixels: Uint8Array; wide: number; high: number } {
  const pixels = new Uint8Array(WIDE * CELL_HIGH * 3);
  TREES.forEach((kind, k) => {
    const tufts = grow(kind);
    const { channels } = paintTree(tufts);
    for (let j = 0; j < CELL_HIGH; j += 1) {
      for (let i = 0; i < CELL_WIDE; i += 1) {
        const from = j * CELL_WIDE + i;
        for (const half of [0, 1]) {
          const to = (j * WIDE + half * (WIDE / 2) + k * CELL_WIDE + i) * 3;
          for (let c = 0; c < 3; c += 1) pixels[to + c] = Math.round(Math.min(1, Math.max(0, channels[half * 3 + c]![from]!)) * 255);
        }
      }
    }
    say(`tree ${k + 1}: ${tufts.count} tufts`);
  });
  return { pixels, wide: WIDE, high: CELL_HIGH };
}
