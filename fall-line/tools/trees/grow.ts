/** Grows a spruce out of small tufts of needles and streaks of snow. The tree is 1 high and stands in the origin. */
import { mix, noise } from '../mountains/noise';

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
  /** How steep the ends of the branches hang down, in radians. */
  hang: number;
  /** How much snow lies on it, 0 to 1. */
  snow: number;
  /** Where the lowest branches are. */
  foot: number;
}

export const TREES: readonly Kind[] = [
  { seed: 3, wide: 0.152, form: 0.66, hang: 0.95, snow: 0.6, foot: 0.045 },
  { seed: 17, wide: 0.172, form: 0.7, hang: 0.85, snow: 0.78, foot: 0.03 },
  { seed: 29, wide: 0.132, form: 0.62, hang: 1.08, snow: 0.42, foot: 0.075 },
];

type Three = readonly [number, number, number];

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
  /** How far the crown reaches at this height. */
  const crown = (z: number): number => kind.wide * (1 - z) ** kind.form * Math.min(1, 0.72 + (z - kind.foot) * 4);

  // The trunk, and the dark inside of the crown: one does not see through a spruce.
  for (let z = -0.01; z < 0.975; z += 0.004) {
    const r = 0.011 * (1 - z) + 0.0012;
    for (let k = 0; k < 9; k += 1) {
      const angle = (k / 9) * Math.PI * 2 + z * 40;
      add(Math.cos(angle) * r * 0.6, Math.sin(angle) * r * 0.6, z, r * 0.62, Math.cos(angle), Math.sin(angle), 0.1, 2);
    }
    if (z < kind.foot + 0.02) continue;
    for (let k = 0; k < 11; k += 1) {
      const angle = random() * Math.PI * 2;
      const away = crown(z) * (0.16 + 0.36 * random());
      add(Math.cos(angle) * away, Math.sin(angle) * away, z - away * 0.3, 0.0055 * (1.1 - z * 0.6), Math.cos(angle), Math.sin(angle), 0.2, 0);
    }
  }

  /** A twig that sinks more and more: `needles` hang on it, and snow lies in a streak on its back. Gives the places along it. */
  const twig = (from: Three, angle: number, long: number, rise: number, sink: number, loaded: number, thick: number): Three[] => {
    const [cx, cy] = [Math.cos(angle), Math.sin(angle)];
    const count = Math.max(3, Math.ceil(long / 0.0034));
    const piece = long / count;
    const line: Three[] = [from];
    let [x, y, z] = from;
    // Snow lies on it as one streak, or it has fallen off.
    const [begin, end] = random() < loaded ? [random() * 0.3, 0.72 + 0.4 * random()] : [2, 2];
    for (let i = 1; i <= count; i += 1) {
      const t = i / count;
      const slope = mix(rise, -sink, t ** 0.75);
      x += cx * Math.cos(slope) * piece;
      y += cy * Math.cos(slope) * piece;
      z += Math.sin(slope) * piece;
      line.push([x, y, z]);
      const full = thick * (1 - t * 0.45);
      if (i % 3 === 0) add(x, y, z, 0.0013, cx * 0.3, cy * 0.3, 1, 2);
      for (let k = 0; k < 3; k += 1) {
        const off = (random() - 0.5) * 2;
        const down = random();
        add(x - cy * off * full * 1.25, y + cx * off * full * 1.25, z - full * (0.35 + 1.7 * down * down), full * (0.62 + 0.4 * random()), cx * 0.8 - cy * off * 0.7, cy * 0.8 + cx * off * 0.7, 0.45 - down * 0.7, 0);
      }
      if (t > begin && t < end) {
        const fat = full * (0.5 + 0.7 * loaded) * (0.8 + 0.4 * random());
        const off = (random() - 0.5) * fat * 0.9;
        add(x - cy * off, y + cx * off, z + full * 0.35 + fat * 0.35, fat, cx * 0.55 - cy * off * 110, cy * 0.55 + cx * off * 110, 1, 1);
      }
    }
    return line;
  };

  let z = kind.foot;
  while (z < 0.972) {
    const gap = 0.0135 + 0.0185 * (1 - z);
    const around = 6 + Math.floor(random() * 3);
    const start = random() * Math.PI * 2;
    // Every storey of branches reaches as far as it wants: that makes the ragged outline.
    const storey = 0.8 + 0.34 * random();
    for (let k = 0; k < around; k += 1) {
      const angle = start + ((k + (random() - 0.5) * 0.7) / around) * Math.PI * 2;
      const foot = z + (random() - 0.5) * gap * 0.8;
      const rough = storey * (0.86 + 0.42 * noise(Math.cos(angle) * 1.3 + 5, Math.sin(angle) * 1.3 + z * 7, kind.seed) + 0.3 * (random() - 0.5));
      const long = Math.max(0.011, crown(foot) * 1.24 * rough);
      const loaded = Math.min(1, Math.max(0, kind.snow * (0.8 + 0.85 * noise(Math.cos(angle) * 2.4 + 3, Math.sin(angle) * 2.4 + foot * 26, kind.seed + 40) + 0.5 * (random() - 0.4))));
      const rise = 0.12 + 0.55 * foot ** 2;
      const sink = kind.hang * (0.8 + 0.4 * random()) * (1.08 - 0.4 * foot);
      const thick = 0.0026 + 0.0018 * Math.min(1, long / 0.12);
      const line = twig([0, 0, foot], angle, long, rise, sink, loaded, thick);
      // Twigs to both sides, nearly in line with the branch, so that all of it hangs like a comb.
      const fingers = Math.max(1, Math.round(long / 0.021));
      for (let f = 0; f < fingers; f += 1) {
        for (const hand of [-1, 1]) {
          const t = 0.14 + (0.74 * (f + random())) / fingers;
          const from = line[Math.min(line.length - 1, Math.floor(t * line.length))]!;
          const reach = long * (0.42 - 0.2 * t) * (0.7 + 0.6 * random()) * Math.min(1, 0.35 + t * 2);
          if (reach < 0.006) continue;
          twig(from, angle + hand * (0.42 + 0.4 * random()), reach, rise - t * sink * 0.7, sink * (0.95 + 0.4 * random()), loaded * (0.7 + 0.4 * random()), thick * 0.86);
        }
      }
    }
    z += gap;
  }
  // The tip: a bare spire with a little snow.
  for (let t = 0; t < 1; t += 0.03) add((random() - 0.5) * 0.002, (random() - 0.5) * 0.002, 0.955 + t * 0.045, 0.0034 * (1 - t * 0.65), random() - 0.5, random() - 0.5, 0.6, random() < kind.snow * 0.5 ? 1 : 0);
  return { count: stuff.length, place: Float32Array.from(place), normal: Float32Array.from(normal), stuff: Uint8Array.from(stuff) };
}
