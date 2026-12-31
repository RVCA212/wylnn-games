/** The shapes of the skis and the poles, for the mesh of the racer. A ski lies along y with the middle of its underside in the origin. A pole hangs from its grip. */
import { ANKLE, HEEL, POLE_LONG, TAIL, TIP } from '../sim/bones';

/** What a corner is made of. These numbers go on from those of the racer, see `tools/racer/body.ts`. */
export const [TOP, BASE, RIM, BINDING, SHAFT, GRIP] = [9, 10, 11, 12, 13, 14] as const;

export interface Solid {
  position: number[];
  normal: number[];
  stuff: number[];
  index: number[];
}

const THICK = 0.013;

type Corner = (p: readonly [number, number, number], n: readonly [number, number, number], kind: number) => number;

function solid(): { out: Solid; corner: Corner } {
  const out: Solid = { position: [], normal: [], stuff: [], index: [] };
  return {
    out,
    corner(p, n, kind) {
      const size = Math.hypot(...n) || 1;
      out.position.push(...p);
      out.normal.push(n[0] / size, n[1] / size, n[2] / size);
      out.stuff.push(kind);
      return out.position.length / 3 - 1;
    },
  };
}

/** Half of the width at this place: narrow under the boot, wide at the shovel, pointed at the tip. */
function widthAt(y: number): number {
  const front = y > 0 ? y / 0.86 : y / TAIL;
  const belly = 0.036 + (y > 0 ? 0.02 : 0.013) * Math.min(1, front) ** 2;
  if (y > 0.86) return belly * Math.sqrt(Math.max(0, 1 - ((y - 0.86) / (TIP - 0.86)) ** 2.2));
  if (y < TAIL + 0.03) return belly * (0.75 + (0.25 * (y - TAIL)) / 0.03);
  return belly;
}

/** The tip is bent up, the tail a little. */
const riseAt = (y: number): number => 0.105 * Math.max(0, (y - 0.7) / (TIP - 0.7)) ** 2 + 0.012 * Math.max(0, (y + 0.7) / (TAIL + 0.7)) ** 2;

/** A box with its edges along the axes. */
function block(corner: Corner, out: Solid, low: readonly [number, number, number], high: readonly [number, number, number], kind: number): void {
  for (let axis = 0; axis < 3; axis += 1) {
    const [a, b] = [(axis + 1) % 3, (axis + 2) % 3];
    for (const way of [0, 1]) {
      const n: [number, number, number] = [0, 0, 0];
      n[axis] = way ? 1 : -1;
      const four = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => {
        const p: [number, number, number] = [0, 0, 0];
        p[axis] = (way ? high : low)[axis]!;
        p[a] = (u ? high : low)[a]!;
        p[b] = (v ? high : low)[b]!;
        return corner(p, n, kind);
      });
      const [p, q, r, s] = four as [number, number, number, number];
      out.index.push(...(way ? [p, q, r, p, r, s] : [p, r, q, p, s, r]));
    }
  }
}

export function skiShape(): Solid {
  const { out, corner } = solid();
  const LONG = 30;
  const ACROSS = 3;
  // More steps where the tip is round.
  const yAt = (i: number): number => TAIL + (TIP - TAIL) * (1 - (1 - i / LONG) ** 1.35) * 0.9999;
  for (const [kind, sign] of [[TOP, 1], [BASE, -1]] as const) {
    const first = out.position.length / 3;
    for (let i = 0; i <= LONG; i += 1) {
      const y = yAt(i);
      const slope = (riseAt(y + 0.004) - riseAt(y - 0.004)) / 0.008;
      for (let j = 0; j <= ACROSS; j += 1) corner([((j / ACROSS) * 2 - 1) * widthAt(y), y, riseAt(y) + (sign > 0 ? THICK : 0)], [0, -slope * sign, sign], kind);
    }
    for (let i = 0; i < LONG; i += 1) {
      for (let j = 0; j < ACROSS; j += 1) {
        const a = first + i * (ACROSS + 1) + j;
        const b = a + ACROSS + 1;
        if (sign > 0) out.index.push(a, a + 1, b + 1, a, b + 1, b);
        else out.index.push(a, b + 1, a + 1, a, b, b + 1);
      }
    }
  }
  // The edge, all the way round.
  const ring: [number, number][] = [];
  for (let i = 0; i <= LONG; i += 1) ring.push([widthAt(yAt(i)), yAt(i)]);
  for (let i = LONG; i >= 0; i -= 1) ring.push([-widthAt(yAt(i)), yAt(i)]);
  const start = out.position.length / 3;
  ring.forEach(([x, y], i) => {
    const [px, py] = ring[(i + ring.length - 1) % ring.length]!;
    const [qx, qy] = ring[(i + 1) % ring.length]!;
    const n = [qy - py, px - qx, 0] as const;
    corner([x, y, riseAt(y) + THICK], n, RIM);
    corner([x, y, riseAt(y)], n, RIM);
  });
  for (let i = 0; i < ring.length; i += 1) {
    const a = start + i * 2;
    const b = start + ((i + 1) % ring.length) * 2;
    out.index.push(a, a + 1, b + 1, a, b + 1, b);
  }
  // The plate under the boot, and the two parts that hold it.
  const sole = ANKLE - 0.094;
  const boot = [-HEEL - 0.098, -HEEL + 0.218] as const;
  block(corner, out, [-0.027, boot[0] - 0.08, THICK], [0.027, boot[1] + 0.06, sole - 0.014], BINDING);
  block(corner, out, [-0.034, boot[0] - 0.02, sole - 0.012], [0.034, boot[0] + 0.05, sole], BINDING);
  block(corner, out, [-0.034, boot[1] - 0.05, sole - 0.012], [0.034, boot[1] + 0.02, sole], BINDING);
  block(corner, out, [-0.026, boot[0] - 0.075, sole - 0.014], [0.026, boot[0] + 0.01, sole + 0.034], BINDING);
  block(corner, out, [-0.023, boot[1] - 0.01, sole - 0.014], [0.023, boot[1] + 0.055, sole + 0.024], BINDING);
  return out;
}

export function poleShape(): Solid {
  const { out, corner } = solid();
  const SIDES = 7;
  /** Rings down the pole: how high, how thick, and of what. */
  const rings: readonly (readonly [number, number, number])[] = [
    [0.075, 0.0, GRIP], [0.075, 0.02, GRIP], [0.055, 0.018, GRIP], [-0.075, 0.016, GRIP], [-0.08, 0.011, GRIP],
    [-0.08, 0.0095, SHAFT], [-POLE_LONG + 0.09, 0.0075, SHAFT],
    [-POLE_LONG + 0.09, 0.012, GRIP], [-POLE_LONG + 0.078, 0.034, GRIP], [-POLE_LONG + 0.066, 0.034, GRIP], [-POLE_LONG + 0.05, 0.008, GRIP], [-POLE_LONG, 0.002, GRIP],
  ];
  rings.forEach(([z, r, kind], i) => {
    const near = rings[i + 1]?.[2] === kind ? rings[i + 1]! : rings[i - 1]!;
    const down = (near[0] - z) * (rings[i + 1]?.[2] === kind ? 1 : -1);
    const wider = (near[1] - r) * (rings[i + 1]?.[2] === kind ? 1 : -1);
    for (let k = 0; k <= SIDES; k += 1) {
      const angle = (k / SIDES) * Math.PI * 2;
      corner([Math.cos(angle) * r, Math.sin(angle) * r, z], [Math.cos(angle) * -down, Math.sin(angle) * -down, wider], kind);
    }
    if (i === 0 || rings[i - 1]![2] !== kind) return;
    for (let k = 0; k < SIDES; k += 1) {
      const a = (i - 1) * (SIDES + 1) + k;
      const b = a + SIDES + 1;
      out.index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  });
  return out;
}
