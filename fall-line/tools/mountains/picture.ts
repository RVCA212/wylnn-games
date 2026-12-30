/** The view from the piste: for every direction, the mountain that stands there, in its light and behind its air. */
import { develop, sunOf, type Mood } from '../../src/world/light';
import { SOUTH, WIDE, smooth } from './land';
import type { Lit } from './light';
import { clamp, cloudy, fractal, mix, noise, step } from './noise';
import { bytes, floats, parallel, task } from './pool';
import { clearSky, type Color } from './sky';

export interface View {
  /** Degrees: the left and the right edge, the lower and the upper one. */
  left: number;
  right: number;
  low: number;
  high: number;
  wide: number;
  tall: number;
}

/** Looks a value up between the points of a grid. */
function between(field: Float32Array, n: number, x: number, y: number): number {
  const u = clamp(((x + WIDE / 2) * n) / WIDE - 0.5, 0, n - 1.001);
  const v = clamp(((y + SOUTH) * n) / WIDE - 0.5, 0, n - 1.001);
  const i = u | 0;
  const j = v | 0;
  const a = u - i;
  const b = v - j;
  const at = j * n + i;
  return (field[at]! * (1 - a) + field[at + 1]! * a) * (1 - b) + (field[at + n]! * (1 - a) + field[at + n + 1]! * a) * b;
}

const surface = (lit: Lit, x: number, y: number): number => smooth(lit.height, lit.n, ((x + WIDE / 2) * lit.n) / WIDE - 0.5, ((y + SOUTH) * lit.n) / WIDE - 0.5);

/** How near the picture begins: the land close by is that of the game itself. */
const NEAREST = 1700;

/** Every so many metres up the air is thinner by two thirds. */
const HAZE = 200;

/** How high the sea of clouds stands at a place, in kilometres on the map, from about -1 to 1. Far away many rolls lie behind each other: only the large ones are left. */
function rolls(x: number, y: number, away: number): number {
  const wx = x + 0.24 * noise(x * 2.3, y * 2.3, 361);
  const wy = y + 0.2 * noise(x * 2.3, y * 2.3, 362);
  return fractal(wx * 0.6 + 3, wy * 1.5, 351, 2, 0.5) * 0.5 + fractal(wx * 2.4, wy * 4.6, 352, 5, 0.66) * (1.2 / (1 + (away / 5) ** 2));
}

/** The light that a place on a mountain sends to the eye. */
function shaded(lit: Lit, mood: Mood, sun: readonly number[], x: number, y: number, z: number, far: number, out: Color): void {
  const cell = WIDE / lit.n;
  // What is far away shows its large shapes only: anything finer would be noise in the picture.
  const e = Math.max(cell * 0.75, far * 0.0032);
  const size = 1 + 2.2 * step(3500, 6500, far);
  const gx = (surface(lit, x + e, y) - surface(lit, x - e, y)) / (2 * e);
  const gy = (surface(lit, x, y + e) - surface(lit, x, y - e)) / (2 * e);
  const wideX = (between(lit.soft, lit.n, x + 12, y) - between(lit.soft, lit.n, x - 12, y)) / 24;
  const wideY = (between(lit.soft, lit.n, x, y + 12) - between(lit.soft, lit.n, x, y - 12)) / 24;
  const slope = Math.hypot(gx, gy);
  const around = Math.hypot(wideX, wideY);
  const hollow = (between(lit.soft, lit.n, x, y) - z) / 9;
  const bowl = (between(lit.softer, lit.n, x, y) - z) / 34;

  // Snow lies where it is not too steep, in gullies more than on ribs, and in patches.
  const [px, py, pz] = [x / size, y / size, z / size];
  const patches = cloudy(px / 34, py / 34, pz / 26, 301) + 0.6 * cloudy(px / 13, py / 13, pz / 9, 302) + 0.35 * cloudy(px / 5.5, py / 5.5, pz / 4, 303) - 0.97;
  // Whole walls are bare, others are white: what stands ahead or behind is snow up to its top, and the far massif is a glacier.
  const walls = noise(x / 520, y / 520, 341) + 0.6 * noise(x / 210, y / 210, 342);
  const ice = Math.max(step(7300, 8600, Math.hypot(x, y)), step(4200, 5600, y) * step(4600, 3200, Math.abs(x)) * 0.95, step(-1500, -3000, y) * 0.55);
  const holds = 1.3 - slope * 0.6 - around * 0.48 + clamp(hollow, -1.2, 1.2) * 0.36 + clamp(bowl, -1, 1) * 0.24 + patches * 0.58 + walls * 0.75 + ice * 1.15;
  const snow = step(-0.08, 0.14, holds);

  // Rock: warm grey granite with dark streaks where water runs, and darker bands.
  const streak = cloudy(x / 7, y / 7, z / 90, 311) * 0.6 + cloudy(x / 2.6, y / 2.6, z / 34, 312) * 0.4;
  const large = cloudy(x / 210, y / 210, z / 150, 313);
  const grey = mix(0.06, 0.2, clamp(streak * 0.95 + large * 0.45 - 0.2, 0, 1));
  // Below, dark woods with snow between the trees.
  const woods = step(-240, -520, z + noise(x / 300, y / 300, 321) * 220) * step(1.25, 0.75, around);
  const tree = woods * step(0.3, 0.62, cloudy(x / 9, y / 9, 0.5, 322) * 0.55 + cloudy(x / 60, y / 60, 0.5, 323) * 0.45);

  // Snow is smooth: it takes its shape from the wider surroundings.
  const wx = mix(gx, mix(gx, wideX, 0.45), snow);
  const wy = mix(gy, mix(gy, wideY, 0.45), snow);
  const bump = (1 - snow) * 0.55 + 0.1;
  const nx0 = -wx + (cloudy(x / 6, y / 6, z / 16, 331) - 0.5) * bump;
  const ny0 = -wy + (cloudy(x / 6, y / 6, z / 16, 332) - 0.5) * bump;
  const l = 1 / Math.hypot(nx0, ny0, 1);
  const facing = Math.max(0, (nx0 * sun[0]! + ny0 * sun[1]! + sun[2]!) * l);
  const sunny = facing * step(-5, 7, z - between(lit.shade, lit.n, x, y));
  const open = between(lit.open, lit.m, x, y) * clamp(1 - hollow * 0.34 - bowl * 0.1, 0.25, 1.25);
  const thrown = between(lit.bounce, lit.m, x, y);

  // The air is thick below and thin above: the crests are clear, and their feet are lost in the haze.
  const thick = Math.abs(z) < 1 ? 1 : (1 - Math.exp(-z / HAZE)) / (z / HAZE);
  const path = (far * thick) / mood.clear;
  // The mist lies in the valley: a soft layer that the eye enters from above.
  const under = Math.max(0, mood.mistTop - z);
  const fog = mood.mist * (1 - Math.exp(-(under * under) / 26000));
  // On the side of the sun the haze is golden, on the other one it is pink.
  const inSun = (0.5 + (0.5 * (x * sun[0]! + y * sun[1]!)) / Math.max(1, Math.hypot(x, y) * Math.hypot(sun[0]!, sun[1]!))) ** 3;
  const BLUE = [0.62, 1, 1.62];
  // From above it is a sea of clouds: rolls behind rolls, bright where they look at the sun, and lavender between them.
  let bank = 0.5;
  let distant = 1;
  if (z < mood.mistTop) {
    const t = mood.mistTop / z;
    const [cx, cy] = [(x * t) / 1000, (y * t) / 1000];
    const away = Math.hypot(cx, cy);
    distant = step(1, 6.5, away);
    const here = rolls(cx, cy, away);
    const flat = 0.035 / Math.hypot(sun[0]!, sun[1]!);
    bank = step(-0.2, 1.2, 0.5 + here * 0.6 + (here - rolls(cx + sun[0]! * flat, cy + sun[1]! * flat, away)) * 0.5);
  }
  for (let k = 0; k < 3; k += 1) {
    const rock = grey * [1.09, 1.0, 0.9][k]!;
    const white = [0.9, 0.92, 0.95][k]!;
    let own = mix(rock, white, snow);
    own = mix(own, [0.035, 0.05, 0.052][k]!, tree * 0.88);
    const light = own * (mood.sunlight[k]! * sunny + mood.skylight[k]! * open + mood.bounce[k]! * thrown * 1.1 * (1.1 - open * 0.6));
    const through = Math.exp(-path * BLUE[k]!);
    const air = mix(mood.air[k]!, mood.skyLow[k]! * 1.04, inSun);
    const seen = light * through + air * (1 - through);
    const cloud = mix(mood.cloudShade[k]!, mood.cloudLit[k]!, bank);
    out[k] = mix(seen, mix(cloud, air, distant * 0.7), fog);
  }
}

const SPLIT = 3;

export const paintView = task(
  'paintView',
  ({ lit, mood, view, pixels, depth }: { lit: Lit; mood: Mood; view: View; pixels: Uint8Array; depth: Float32Array }, from, to) => {
    const sun = sunOf(mood);
    const { wide, tall } = view;
    const rows = tall * SPLIT;
    const sum = new Float32Array(tall * 3);
    const hits = new Float32Array(tall);
    const tangent = new Float32Array(rows + 1);
    for (let k = 0; k <= rows; k += 1) tangent[k] = Math.tan(((view.low + ((view.high - view.low) * k) / rows) * Math.PI) / 180);
    const color: Color = [0, 0, 0];
    for (let column = from; column < to; column += 1) {
      sum.fill(0);
      hits.fill(0);
      for (let part = 0; part < SPLIT; part += 1) {
        const angle = view.left + ((view.right - view.left) * (column + (part + 0.5) / SPLIT)) / wide;
        const dx = Math.sin((angle * Math.PI) / 180);
        const dy = Math.cos((angle * Math.PI) / 180);
        let row = 0;
        let r = NEAREST;
        let z = surface(lit, dx * r, dy * r);
        // What lies under the first point is hidden by the game's own snow: it gets the color of that point.
        for (; row < rows && tangent[row]! < z / r; row += 1) {
          const far = Math.hypot(r, z);
          shaded(lit, mood, sun, dx * r, dy * r, z, far, color);
          const at = (row / SPLIT) | 0;
          for (let k = 0; k < 3; k += 1) sum[at * 3 + k] = sum[at * 3 + k]! + color[k]!;
          hits[at] = hits[at]! + 1;
        }
        while (row < rows) {
          const next = r + Math.max(3, r * 0.0011);
          const x = dx * next;
          const y = dy * next;
          if (Math.abs(x) > WIDE / 2 - 60 || y > WIDE - SOUTH - 60 || y < -SOUTH + 60) break;
          const high = surface(lit, x, y);
          while (row < rows && tangent[row]! < high / next) {
            // Where the line of sight crosses the slope between the last point and this one.
            const t = clamp((tangent[row]! * r - z) / (high - z - tangent[row]! * (next - r)), 0, 1);
            const rr = r + (next - r) * t;
            const zz = z + (high - z) * t;
            shaded(lit, mood, sun, dx * rr, dy * rr, zz, Math.hypot(rr, zz), color);
            const at = (row / SPLIT) | 0;
            for (let k = 0; k < 3; k += 1) sum[at * 3 + k] = sum[at * 3 + k]! + color[k]!;
            hits[at] = hits[at]! + 1;
            if (part === 1 && row % SPLIT === 1) depth[at * wide + column] = rr;
            row += 1;
          }
          r = next;
          z = high;
        }
      }
      const angle = ((view.left + ((view.right - view.left) * (column + 0.5)) / wide) * Math.PI) / 180;
      for (let j = 0; j < tall; j += 1) {
        const all = SPLIT * SPLIT;
        const hit = hits[j]!;
        const at = ((tall - 1 - j) * wide + column) * 3;
        color[0] = color[1] = color[2] = 0;
        if (hit < all) {
          const up = ((view.low + ((view.high - view.low) * (j + 0.5)) / tall) * Math.PI) / 180;
          const x = Math.sin(angle) * Math.cos(up);
          const y = Math.cos(angle) * Math.cos(up);
          const z = Math.sin(up);
          clearSky(x, y, z, mood, sun, color);
        }
        for (let k = 0; k < 3; k += 1) {
          const light = (sum[j * 3 + k]! + color[k]! * (all - hit)) / all;
          pixels[at + k] = clamp(Math.round(develop(light) * 255), 0, 255);
        }
      }
    }
  },
);

export async function takePicture(lit: Lit, mood: Mood, view: View): Promise<{ pixels: Uint8Array; depth: Float32Array }> {
  const pixels = bytes(view.wide * view.tall * 3);
  const depth = floats(view.wide * view.tall);
  await parallel(paintView, { lit, mood, view, pixels, depth }, view.wide, 8);
  return { pixels, depth };
}
