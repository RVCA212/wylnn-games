/**
 * How the hands hold a club. The model's hands are open and have no bones in the fingers, so the fingers are
 * bent round the grip once, when the model is loaded.
 *
 * Everything here is in a hand's own space, in metres from the wrist: `d` toward the knuckles, `t` toward the
 * thumb and `p` out of the palm. The two hands are mirror images, so the same numbers do for both.
 */
import type { Part } from './model';
import type { Vec3 } from './rig';

/** The shaft lies across the hand at this angle to the way of the knuckles, toward the thumb. */
const ACROSS = (63 * Math.PI) / 180;

export const GRIP = {
  cos: Math.cos(ACROSS),
  sin: Math.sin(ACROSS),
  /** The middle of the grip is this far from the wrist, toward the knuckles and out of the palm. */
  along: 0.105,
  above: 0.031,
} as const;

/** From the middle of the grip to the middle of a finger that is closed round it. */
const ROUND = 0.0195;
/** The skin flattens where it presses on the grip: it comes no nearer to the middle than this. */
const PRESSED = 0.0085;
/** Up to this `t` each finger goes, from the little one to the first. */
const FINGERS = [-0.03, -0.008, 0.021, Infinity] as const;
/** How far the middle of each finger is from the middle of the grip while the hand is open, and how much farther for each metre up the finger. */
const MIDDLES = [[0.0215, -0.318], [0.0256, -0.078], [0.0247, 0.076], [0.0084, 0.128]] as const;
/** Where the thumb begins, its tip in the model, and where the tip lies on the club. */
const THUMB_ROOT = [0.045, 0.034, 0.018] as const;
const THUMB_OPEN = [0.074, 0.074, 0.08] as const;
const THUMB_SHUT = [0.107, 0.064, 0.056] as const;

type Triple = readonly [number, number, number];
const minus = (a: Triple, b: Triple): Triple => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Triple, b: Triple): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Triple, b: Triple): Triple => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Triple): Triple => {
  const size = Math.hypot(...a) || 1;
  return [a[0] / size, a[1] / size, a[2] / size];
};
const smoothstep = (from: number, to: number, value: number): number => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** Turns `a` about an axis. */
function turn(a: Triple, axis: Triple, angle: number): Triple {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const side = cross(axis, a);
  const along = dot(axis, a) * (1 - c);
  return [a[0] * c + side[0] * s + axis[0] * along, a[1] * c + side[1] * s + axis[1] * along, a[2] * c + side[2] * s + axis[2] * along];
}

const thumbOpen = unit(minus(THUMB_OPEN, THUMB_ROOT));
const thumbShut = unit(minus(THUMB_SHUT, THUMB_ROOT));
const thumbAxis = unit(cross(thumbOpen, thumbShut));
const thumbAngle = Math.acos(dot(thumbOpen, thumbShut));

/** How far a place is from the middle of the grip, toward the fingers. */
const beside = (at: Triple): number => (at[0] - GRIP.along) * GRIP.sin - at[1] * GRIP.cos;
/** The thumb is on the wrist's side of the grip, the fingers on the other. */
const isFinger = (at: Triple): boolean => at[2] > GRIP.above && beside(at) > -0.004;
const fingerOf = (at: Triple): number => FINGERS.findIndex((end) => at[1] < end);

/** Closes the hands of a piece of the model. What is not on a hand stays as it is. */
export function closeHands(part: Part, joints: Record<string, Vec3>, handBones: readonly [number, number]): Part {
  const position = part.position.slice();
  const normal = part.normal.slice();
  for (const [side, letter] of (['L', 'R'] as const).entries()) {
    const point = (name: string): Triple => [joints[name + letter]!.x, joints[name + letter]!.y, joints[name + letter]!.z];
    const wrist = point('hand');
    const d = unit(minus(point('knuckle'), wrist));
    const thumb = minus(point('thumb'), wrist);
    const out = dot(thumb, d);
    const t = unit([thumb[0] - d[0] * out, thumb[1] - d[1] * out, thumb[2] - d[2] * out]);
    const across = cross(d, t);
    const p: Triple = side === 0 ? across : [-across[0], -across[1], -across[2]];
    const inHand = (a: Triple): Triple => [dot(a, d), dot(a, t), dot(a, p)];
    const inModel = (a: Triple): Triple => [d[0] * a[0] + t[0] * a[1] + p[0] * a[2], d[1] * a[0] + t[1] * a[1] + p[1] * a[2], d[2] * a[0] + t[2] * a[1] + p[2] * a[2]];

    for (let i = 0; i < position.length; i += 3) {
      let held = 0;
      for (let k = 0; k < 4; k += 1) if (part.joints[(i / 3) * 4 + k] === handBones[side]) held += part.weights[(i / 3) * 4 + k]!;
      if (held < 128) continue;
      let at = inHand(minus([position[i]!, position[i + 1]!, position[i + 2]!], wrist));
      let facing = inHand([normal[i]!, normal[i + 1]!, normal[i + 2]!]);
      if (isFinger(at)) {
        // Above the grip a finger goes on round it, as far as it is long.
        const high = at[2] - GRIP.above;
        const angle = high / ROUND;
        const [c, s] = [Math.cos(angle), Math.sin(angle)];
        const [middle, lean] = MIDDLES[fingerOf(at)]!;
        const bent = smoothstep(0, 0.012, high);
        const off = Math.max(beside(at) - (middle + lean * high - ROUND) * bent, PRESSED * bent);
        const move = off * c - beside(at);
        at = [at[0] + GRIP.sin * move, at[1] - GRIP.cos * move, GRIP.above + off * s];
        const level = facing[0] * GRIP.sin - facing[1] * GRIP.cos;
        const change = level * c - facing[2] * s - level;
        facing = [facing[0] + GRIP.sin * change, facing[1] - GRIP.cos * change, level * s + facing[2] * c];
      } else {
        // The thumb lies down along the shaft.
        const from = minus(at, THUMB_ROOT);
        const share = smoothstep(-0.004, 0.026, dot(from, thumbOpen)) * (1 - smoothstep(-0.026, -0.008, beside(at))) * smoothstep(0.012, 0.034, at[1]);
        if (share > 0) {
          const moved = turn(from, thumbAxis, thumbAngle * share);
          at = [moved[0] + THUMB_ROOT[0], moved[1] + THUMB_ROOT[1], moved[2] + THUMB_ROOT[2]];
          facing = turn(facing, thumbAxis, thumbAngle * share);
        }
      }
      const place = inModel(at);
      position.set([place[0] + wrist[0], place[1] + wrist[1], place[2] + wrist[2]], i);
      normal.set(inModel(facing), i);
    }
  }
  return { ...part, position, normal };
}
