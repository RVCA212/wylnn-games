/** Grows a spruce out of small tufts of needles and pillows of snow. The tree is 1 high and stands in the origin. */
import { noise } from '../mountains/noise';

/** A round spot of a tree: where it is, how big, which way it looks, and what it is made of. */
export interface Tufts {
  count: number;
  /** x, y, z and the radius. */
  place: Float32Array;
  normal: Float32Array;
  /** 0 needles, 1 snow, 2 wood. */
  stuff: Uint8Array;
}

export interface Kind {
  seed: number;
  /** The reach of the lowest branches. */
  wide: number;
  /** How the crown gets slimmer to the top: 1 is a straight cone, less is a fuller one. */
  form: number;
  /** How far the branches hang down. */
  hang: number;
  /** How much snow lies on it, 0 to 1. */
  snow: number;
  /** Where the lowest branches are. */
  foot: number;
}

export const TREES: readonly Kind[] = [
  { seed: 3, wide: 0.125, form: 0.8, hang: 0.62, snow: 0.44, foot: 0.035 },
  { seed: 17, wide: 0.142, form: 0.95, hang: 0.5, snow: 0.6, foot: 0.02 },
  { seed: 29, wide: 0.108, form: 0.72, hang: 0.78, snow: 0.3, foot: 0.07 },
];

export function grow(kind: Kind): Tufts {
  let state = kind.seed * 7919;
  const random = (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) | 0;
    return ((state >>> 8) & 0xffffff) / 0xffffff;
  };
  const place: number[] = [];
  const normal: number[] = [];
  const stuff: number[] = [];
  const add = (x: number, y: number, z: number, r: number, nx: number, ny: number, nz: number, what: number): void => {
    const l = 1 / Math.max(1e-6, Math.hypot(nx, ny, nz));
    place.push(x, y, z, r);
    normal.push(nx * l, ny * l, nz * l);
    stuff.push(what);
  };
  // The trunk.
  for (let z = -0.01; z < 0.97; z += 0.004) {
    const r = 0.0105 * (1 - z) + 0.0012;
    for (let k = 0; k < 9; k += 1) {
      const angle = (k / 9) * Math.PI * 2 + z * 40;
      add(Math.cos(angle) * r * 0.6, Math.sin(angle) * r * 0.6, z, r * 0.62, Math.cos(angle), Math.sin(angle), 0.1, 2);
    }
  }
  let z = kind.foot;
  while (z < 0.988) {
    const share = z;
    const around = 5 + Math.floor(random() * 3);
    const start = random() * Math.PI * 2;
    for (let k = 0; k < around; k += 1) {
      const angle = start + ((k + (random() - 0.5) * 0.75) / around) * Math.PI * 2;
      // Uneven all round, as the wind and the neighbours have made it.
      const rough = 0.83 + 0.42 * noise(Math.cos(angle) * 1.3 + 5, Math.sin(angle) * 1.3 + z * 7, kind.seed) + 0.34 * (random() - 0.5);
      if (random() < 0.05) continue;
      const long = Math.max(0.006, kind.wide * (1 - share) ** kind.form * rough * Math.min(1, 0.75 + (share - kind.foot) * 3));
      branch(angle, z + (random() - 0.5) * 0.012, long, share);
    }
    z += 0.0085 + 0.0125 * (1 - share) + random() * 0.004;
  }
  // The tip.
  for (let t = 0; t < 1; t += 0.05) add((random() - 0.5) * 0.002, (random() - 0.5) * 0.002, 0.965 + t * 0.035, 0.0026 * (1 - t * 0.6), random() - 0.5, random() - 0.5, 0.6, 0);

  function branch(angle: number, foot: number, long: number, share: number): void {
    const [cx, cy] = [Math.cos(angle), Math.sin(angle)];
    // Upwards near the top, hanging farther down, and the ends come up again.
    const lift = 0.62 * share ** 1.6 - 0.18;
    const hang = kind.hang * (1.05 - share) * (0.8 + 0.4 * random());
    const at = (t: number): number => foot + long * (lift * t - hang * t * t + hang * 0.42 * t * t * t);
    const loaded = kind.snow * (0.62 + 0.75 * noise(cx * 2.4 + 3, cy * 2.4 + foot * 26, kind.seed + 40) + 0.5 * (random() - 0.35));
    const step = 0.0052;
    const count = Math.max(2, Math.ceil(long / step));
    for (let i = 0; i <= count; i += 1) {
      const t = i / count;
      const r = long * t;
      const [x, y, h] = [cx * r, cy * r, at(t)];
      if (t > 0.04 && i % 2 === 0) add(x, y, h, 0.0017 * (1 - t * 0.6), cx * 0.3, cy * 0.3, 1, 2);
      // Twigs to both sides, shorter to the end, that hang like a curtain.
      if (t > 0.1) {
        for (const hand of [-1, 1]) {
          const reach = (0.1 * long + 0.0045 + 0.3 * long * (1 - t) ** 0.8 * Math.min(1, t * 3.4)) * (0.7 + 0.6 * random());
          const open = 0.85 + (random() - 0.5) * 0.5;
          const [dx, dy] = [cx * Math.cos(open) - cy * Math.sin(open) * hand, cy * Math.cos(open) + cx * Math.sin(open) * hand];
          const droop = 0.35 + 0.5 * random() + 0.35 * (1 - share);
          const tufts = Math.max(2, Math.ceil(reach / 0.0033));
          for (let j = 0; j <= tufts; j += 1) {
            const s = j / tufts;
            const d = reach * s;
            const drop = -droop * d * (0.35 + 0.65 * s);
            const [px, py, pz] = [x + dx * d + (random() - 0.5) * 0.0016, y + dy * d + (random() - 0.5) * 0.0016, h + drop - 0.0012 + (random() - 0.5) * 0.002];
            add(px, py, pz, (0.0021 + 0.0011 * random()) * (1 - s * 0.4), cx * 0.75 + dx * 0.4 + (random() - 0.5) * 0.9, cy * 0.75 + dy * 0.4 + (random() - 0.5) * 0.9, 0.42 + (random() - 0.4) * 0.8, 0);
            // Snow on the inner part of a twig.
            if (loaded > 0.3 && s < 0.25 + loaded * 0.62 && t > 0.22 && random() < loaded * 1.15) {
              add(px, py, pz + 0.0024 + 0.0012 * loaded, 0.0027 + 0.0021 * loaded * random(), cx * 0.45 + dx * 0.35 + (random() - 0.5) * 0.35, cy * 0.45 + dy * 0.35 + (random() - 0.5) * 0.35, 1, 1);
            }
          }
        }
      }
      // A pillow along the branch.
      if (t > 0.2 && loaded > 0.22 && random() < 0.55 + loaded) {
        const fat = (0.0029 + 0.0042 * loaded * Math.sin(Math.min(1, t * 1.15) * Math.PI) ** 0.6) * (0.75 + 0.5 * random());
        for (let k = 0; k < 2; k += 1) {
          const off = (random() - 0.5) * fat * 1.6;
          add(x - cy * off, y + cx * off, h + fat * 0.75, fat, cx * 0.42 - cy * off * 90, cy * 0.42 + cx * off * 90, 1, 1);
        }
      }
    }
  }
  return { count: stuff.length, place: Float32Array.from(place), normal: Float32Array.from(normal), stuff: Uint8Array.from(stuff) };
}
