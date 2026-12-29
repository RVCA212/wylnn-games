/** The shape of the board with its bindings: the middle of its underside in the origin, the nose along y, the toe edge at +x for a regular rider. */
import { DUCK, HEEL, STANCE } from '../sim/bones';

/** What a corner of the board is made of. These numbers go on from those of the rider, see `tools/rider/body.ts`. */
export const [TOP, BASE, RIM, BINDING, STRAP] = [8, 9, 10, 11, 12] as const;

export const HALF_LONG = 0.765;
const THICK = 0.011;

/** Half of the width, at this distance along the board: narrow in the middle, wide at the feet's ends, round at the tips. */
function widthAt(along: number): number {
  const a = Math.abs(along);
  const flat = 0.575;
  const belly = 0.124 + 0.024 * Math.min(1, a / flat) ** 2;
  if (a <= flat) return belly;
  const t = (a - flat) / (HALF_LONG - flat);
  return belly * (1 - t ** 2.6) ** 0.5;
}

const riseAt = (along: number): number => Math.max(0, (Math.abs(along) - 0.53) / (HALF_LONG - 0.53)) ** 2 * 0.092;

export interface Solid {
  position: number[];
  normal: number[];
  stuff: number[];
  index: number[];
}

export function boardShape(): Solid {
  const out: Solid = { position: [], normal: [], stuff: [], index: [] };
  const corner = (p: readonly number[], n: readonly number[], kind: number): number => {
    const size = Math.hypot(n[0]!, n[1]!, n[2]!) || 1;
    out.position.push(p[0]!, p[1]!, p[2]!);
    out.normal.push(n[0]! / size, n[1]! / size, n[2]! / size);
    out.stuff.push(kind);
    return out.position.length / 3 - 1;
  };
  const LONG = 36;
  const ACROSS = 6;
  const yAt = (i: number): number => {
    // More steps at the round ends.
    const t = (i / LONG) * 2 - 1;
    return HALF_LONG * 0.9999 * (Math.sin((t * Math.PI) / 2) * 0.55 + t * 0.45);
  };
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
    const n = [qy - py, px - qx, 0];
    corner([x, y, riseAt(y) + THICK], n, RIM);
    corner([x, y, riseAt(y)], n, RIM);
  });
  for (let i = 0; i < ring.length; i += 1) {
    const a = start + i * 2;
    const b = start + ((i + 1) % ring.length) * 2;
    out.index.push(a, a + 1, b + 1, a, b + 1, b);
  }

  // ---- The bindings.
  for (const [end, duck] of [[1, DUCK[0]], [-1, DUCK[1]]] as const) {
    // The foot's own axes: `t` to the toes, `s` to its right.
    const [tx, ty] = [Math.cos(duck), Math.sin(duck) * end];
    const [sx, sy] = [ty, -tx];
    const ox = -HEEL - 0.005 * tx;
    const oy = STANCE * end;
    /** From the foot: to its right, to the toes, up. */
    const put = (s: number, t: number, z: number): number[] => [ox + sx * s + tx * t, oy + sy * s + ty * t, THICK + z];
    const way = (s: number, t: number, z: number): number[] => [sx * s + tx * t, sy * s + ty * t, z];
    const sheet = (rows: number, cols: number, at: (u: number, v: number) => [number, number, number], kind: number, thick = 0): void => {
      for (const face of thick ? [1, -1] : [1]) {
        const first = out.position.length / 3;
        for (let i = 0; i <= rows; i += 1) {
          for (let j = 0; j <= cols; j += 1) {
            const [u, v] = [i / rows, j / cols];
            const p = at(u, v);
            const a = at(Math.min(1, u + 0.01), v);
            const b = at(Math.max(0, u - 0.01), v);
            const c = at(u, Math.min(1, v + 0.01));
            const d = at(u, Math.max(0, v - 0.01));
            const e = [a[0] - b[0], a[1] - b[1], a[2] - b[2]] as const;
            const f = [c[0] - d[0], c[1] - d[1], c[2] - d[2]] as const;
            const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]] as const;
            const l = Math.hypot(...n) || 1;
            const k = (face * thick) / 2 / l;
            corner(put(p[0] + n[0] * k, p[1] + n[1] * k, p[2] + n[2] * k), way(n[0] * face, n[1] * face, n[2] * face), kind);
          }
        }
        for (let i = 0; i < rows; i += 1) {
          for (let j = 0; j < cols; j += 1) {
            const a = first + i * (cols + 1) + j;
            const b = a + cols + 1;
            if (face > 0) out.index.push(a, b, a + 1, a + 1, b, b + 1);
            else out.index.push(a, a + 1, b, a + 1, b + 1, b);
          }
        }
      }
    };
    // The plate under the boot, with raised sides.
    sheet(6, 8, (u, v) => {
      const s = (v * 2 - 1) * 0.071;
      return [s, -0.1 + u * 0.27, 0.004 + 0.034 * Math.max(0, Math.abs(v * 2 - 1) * 2.6 - 1.6) * (1 - 0.75 * u)];
    }, BINDING, 0.008);
    // The back that the calf leans on.
    sheet(8, 10, (u, v) => {
      const angle = (v * 2 - 1) * (1.4 - 0.62 * u * u);
      const r = 0.086 - 0.004 * u;
      return [Math.sin(angle) * r * 0.98, -0.014 - Math.cos(angle) * r * 1.02 + u * 0.022, 0.02 + u * 0.165 * (1 - 0.12 * (v * 2 - 1) ** 2)];
    }, BINDING, 0.009);
    // Two straps over the boot.
    for (const [t0, t1, high, wide, lean] of [[-0.012, 0.03, 0.142, 0.084, 0.045], [0.12, 0.152, 0.092, 0.067, 0.0]] as const) {
      sheet(2, 14, (u, v) => {
        const angle = v * Math.PI;
        return [Math.cos(angle) * wide, t0 + (t1 - t0) * u + lean * Math.sin(angle), 0.018 + Math.sin(angle) ** 0.7 * high * (1 - 0.08 * u)];
      }, STRAP, 0.008);
    }
  }
  return out;
}
