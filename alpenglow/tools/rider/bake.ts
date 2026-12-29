/** Turns the rider's shapes into corners and triangles: see `tools/bake-rider.mjs`. */
import { BONES, JOINTS, type Joint, type Triple } from '../../src/sim/bones';
import { packNumbers } from '../../src/world/pack';
import { PARTS, STUFF, everything, helmet, jacket, lens, pants, sleeves } from './body';
import { skin } from './shapes';

const J: Record<Joint, Triple> = JOINTS;
const step = (a: number, b: number, v: number): number => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Metres from joint `a` towards joint `b`, along the bone. */
function along(a: Triple, b: Triple, x: number, y: number, z: number): number {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
  return ((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / Math.hypot(...d);
}

/** Which bones move a corner, and how much. */
function weigh(stuff: number, x: number, y: number, z: number): [Joint, number][] {
  const S = x < 0 ? 'L' : 'R';
  const arm: Joint = `arm${S}`;
  const fore: Joint = `fore${S}`;
  const hand: Joint = `hand${S}`;
  const foot: Joint = `foot${S}`;
  switch (stuff) {
    case STUFF.helmet:
    case STUFF.lens:
    case STUFF.frame:
      return [['head', 1]];
    case STUFF.scarf: {
      const up = step(1.47, 1.56, z);
      return [['head', up], ['neck', (1 - up) * 0.6], ['chest', (1 - up) * 0.4]];
    }
    case STUFF.boot:
      return [[foot, 1]];
    case STUFF.glove: {
      const on = step(-0.045, 0.02, along(J[fore], J[hand], x, y, z) - 0.26);
      return [[hand, on], [fore, 1 - on]];
    }
    case STUFF.pants: {
      const low = step(0.99, 0.79, z);
      const right = step(-0.045, 0.045, x);
      const out: [Joint, number][] = [['pelvis', 1 - low]];
      for (const [side, part] of [['L', 1 - right], ['R', right]] as const) {
        const over = along(J[`thigh${side}`], J[`shin${side}`], x, y, z) - 0.416;
        const knee = step(-0.085, 0.085, over);
        const ankle = step(0.17, 0.08, z) * 0.75;
        out.push([`thigh${side}`, low * part * (1 - knee)], [`shin${side}`, low * part * knee * (1 - ankle)], [`foot${side}`, low * part * knee * ankle]);
      }
      return out;
    }
    default: {
      // On the sleeve itself all of it, and a little of the cloth next to it.
      const near = step(0.042, 0.007, sleeves(x, y, z)) * step(0.16, 0.22, Math.abs(x) + step(1.3, 1.36, z) * 0.05);
      const reach = along(J[arm], J[fore], x, y, z);
      const on = near * step(-0.075, 0.085, reach);
      const elbow = step(-0.07, 0.07, (reach - 0.288 + along(J[fore], J[hand], x, y, z)) / 2);
      const low = step(1.16, 0.9, z);
      const collar = step(1.43, 1.51, z) * 0.7;
      const rest = 1 - on;
      // The hem gives way to a raised knee.
      const hem = step(0.97, 0.8, z) * step(-0.06, 0.08, y) * 0.8;
      const right = step(-0.08, 0.08, x);
      return [[arm, on * (1 - elbow)], [fore, on * elbow], ['pelvis', rest * low * (1 - hem)], ['thighL', rest * low * hem * (1 - right)], ['thighR', rest * low * hem * right], ['neck', rest * (1 - low) * collar], ['chest', rest * (1 - low) * (1 - collar)]];
    }
  }
}

/** Directions spread over half a ball. */
const WAYS = Array.from({ length: 28 }, (_, i) => {
  const up = Math.sqrt(1 - (i + 0.5) / 28);
  const flat = Math.sqrt(1 - up * up);
  const angle = i * 2.399963;
  return [Math.cos(angle) * flat, Math.sin(angle) * flat, up] as const;
});

/** How much light gets to a corner past the other parts of the rider. */
function open(x: number, y: number, z: number, nx: number, ny: number, nz: number): number {
  const s = Math.sign(nz || 1);
  const a = -1 / (s + nz);
  const b = nx * ny * a;
  const t = [1 + s * nx * nx * a, s * b, -s * nx] as const;
  const u = [b, s + ny * ny * a, -ny] as const;
  let sum = 0;
  for (const [i, j, k] of WAYS) {
    const dx = t[0] * i + u[0] * j + nx * k;
    const dy = t[1] * i + u[1] * j + ny * k;
    const dz = t[2] * i + u[2] * j + nz * k;
    let far = 0.02;
    let free = 1;
    for (let n = 0; n < 9 && far < 0.42; n += 1) {
      const d = everything(x + nx * 0.006 + dx * far, y + ny * 0.006 + dy * far, z + nz * 0.006 + dz * far);
      free = Math.min(free, Math.max(0, (d * 5) / far + 0.15));
      if (d < 0.002) {
        free = 0;
        break;
      }
      far += Math.max(0.014, d);
    }
    sum += free;
  }
  return Math.min(1, sum / WAYS.length);
}

export function bakeRider(say: (text: string) => void): Uint8Array {
  const position: number[] = [];
  const normal: number[] = [];
  const bones: number[] = [];
  const weights: number[] = [];
  const stuff: number[] = [];
  const index: number[] = [];
  for (const part of PARTS) {
    const { position: p, normal: n, index: tris } = skin(part.shape, part.low, part.high, part.size, part.stuff === STUFF.jacket || part.stuff === STUFF.pants ? 0.004 : 0.002);
    const first = position.length / 3;
    // Corners that lie deep inside other clothes are never seen: their triangles are left out.
    const hidden = new Uint8Array(p.length / 3);
    for (let i = 0; i < hidden.length; i += 1) {
      const [x, y, z] = [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!];
      if (part.stuff === STUFF.pants) hidden[i] = jacket(x, y, z) < -0.006 && z > 0.83 ? 1 : 0;
      if (part.stuff === STUFF.boot) hidden[i] = pants(x, y, z) < -0.012 ? 1 : 0;
      if (part.stuff === STUFF.scarf) hidden[i] = jacket(x, y, z) < -0.012 || helmet(x, y, z) < -0.006 ? 1 : 0;
      if (part.stuff === STUFF.frame) hidden[i] = lens(x, y, z) < 0.004 && y < 0.17 - Math.abs(x) * 0.6 ? 1 : 0;
      // The inside of the lens, and what the helmet covers.
      if (part.stuff === STUFF.lens) hidden[i] = n[i * 3 + 1]! < -0.2 ? 1 : 0;
    }
    const kept = new Int32Array(hidden.length).fill(-1);
    let count = 0;
    const take = (i: number): number => {
      if (kept[i]! >= 0) return kept[i]!;
      const [x, y, z] = [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!];
      const [nx, ny, nz] = [n[i * 3]!, n[i * 3 + 1]!, n[i * 3 + 2]!];
      kept[i] = first + count;
      count += 1;
      position.push(x, y, z);
      normal.push(nx, ny, nz);
      stuff.push(part.stuff, Math.round(open(x, y, z, nx, ny, nz) * 255));
      const list = weigh(part.stuff, x, y, z).filter(([, w]) => w > 0.004).sort((a, b) => b[1] - a[1]).slice(0, 4);
      const all = list.reduce((sum, [, w]) => sum + w, 0);
      let left = 255;
      for (let k = 0; k < 4; k += 1) {
        const one = list[k];
        const w = one ? (k === list.length - 1 ? left : Math.min(left, Math.round((one[1] / all) * 255))) : 0;
        left -= w;
        bones.push(one ? BONES.indexOf(one[0]) : 0);
        weights.push(w);
      }
      return kept[i]!;
    };
    let shown = 0;
    for (let k = 0; k < tris.length; k += 3) {
      const [a, b, c] = [tris[k]!, tris[k + 1]!, tris[k + 2]!];
      if (hidden[a] && hidden[b] && hidden[c]) continue;
      index.push(take(a), take(b), take(c));
      shown += 1;
    }
    say(`part ${part.stuff}: ${count} corners, ${shown} triangles`);
  }
  if (position.length / 3 > 65535) throw new Error('Too many corners');
  return packNumbers(
    {
      // Tenths of a millimetre.
      position: Int16Array.from(position, (v) => Math.round(v * 10000)),
      normal: Int16Array.from(normal, (v) => Math.round(v * 32767)),
      bones: Uint8Array.from(bones),
      weights: Uint8Array.from(weights),
      stuff: Uint8Array.from(stuff),
      index: Uint16Array.from(index),
    },
    { bones: BONES },
  );
}
