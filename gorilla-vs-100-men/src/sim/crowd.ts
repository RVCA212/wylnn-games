/**
 * The hundred men: what each of them wants, where he goes, and which motion he shows. Everything about man number 7 is at
 * place 7 of long lists, so that a hundred men cost a phone next to nothing.
 *
 * Most men stand around the gorilla and shout. A few at a time get the nerve to go for him: they punch and kick, or jump on
 * him and hold on. Who gets hit falls (see tumble.ts), and who can still stand gets up again.
 */
import { TAU, clamp, follow, mix, smoothstep, turnTo, wrap, type Roll } from '../math/numbers';
import { axisQuat, mixQuat } from '../math/quat';
import { EVENT, type Events } from './events';
import { RULES } from './rules';
import { WEIGHTS, createTumble, type ManBoneEnds, type Tumble } from './tumble';

export const MEN = 100;
/** How far from the middle the men can go. The eye needs the rest of the way to the trees. */
export const CLEARING = 22.5;

/** What a man is doing. */
export const DO = { stand: 0, rush: 1, strike: 2, leap: 3, cling: 4, shove: 5, fall: 6, lie: 7, rise: 8, flee: 9, held: 10, out: 11, cower: 12, cheer: 13 } as const;

export interface MoveEntry {
  start: number;
  frames: number;
  loop: boolean;
  speed: number;
  fps?: number;
  /** For getting up: where the hips are at first. */
  hips?: [number, number, number];
}
export interface MoveBook {
  fps: number;
  rows: number;
  /** The joints are whole numbers: this many metres are 32767. */
  size: number;
  moves: Record<string, MoveEntry>;
}
export interface CrowdStuff {
  bones: ManBoneEnds[];
  moves: MoveBook;
  /** For every row of the motions the places of the weights that a falling body is made of. */
  joints: Int16Array;
}

/** The numbers that the picture needs of each man, see render/men.ts. */
export const DRAWN = 16;
const BONE_ROWS = 16 * 12;

/** What the men know about the gorilla. */
export interface Target {
  x: number;
  z: number;
  yaw: number;
  /** How fast he is. */
  speed: number;
  /** Nobody hits him now: he is too wild, or the fight is over. */
  safe: boolean;
  /** Men hurt him this much. */
  hurt(much: number, x: number, y: number, z: number): void;
  holds: number;
  holdAt(hold: number, place: Float32Array, p: number, turn: Float32Array, t: number): void;
}

export interface Crowd {
  doing: Uint8Array;
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  yaw: Float32Array;
  /** How fast he walks. */
  vx: Float32Array;
  vz: Float32Array;
  /** Down to 0. At the start the weakest and the strongest are far apart, see rules.ts. */
  life: Float32Array;
  size: Float32Array;
  /** The last blow that hit him, so that no blow hits twice. */
  blow: Int32Array;
  /** Which hold he has, or -1. */
  hold: Int8Array;
  tumble: Tumble;
  /** How many are still in the fight, and how many hold on to the gorilla. */
  left: number;
  clinging: number;
  /** How many on their feet are within a few steps of him. */
  near: number;
  /** How many may go for him at once, how many may hang on him, and how long until the next group gets going. */
  nerve: number;
  grip: number;
  pause: number;
  /** How hard they hit. */
  fury: number;
  /** Everybody jumps on him now. */
  heap: boolean;
  /** Knocks a man down. `harm` is how much of his life it takes. Returns true if that was it for him. */
  knock(man: number, harm: number, vx: number, vy: number, vz: number, spin?: number): boolean;
  take(man: number, place: Float32Array): void;
  letGo(man: number, vx: number, vy: number, vz: number, spin: number): void;
  /** Hurts the man in the gorilla's hand. Returns true if that was it for him. */
  squeeze(man: number, harm: number): boolean;
  /** Scares the men near a place. */
  scare(x: number, z: number, range: number): void;
  cheer(): void;
  /** Puts everybody in a ring around the middle. */
  gather(): void;
  step(dt: number, target: Target): void;
  /** Fills in what the picture needs. */
  draw(state: Float32Array, loose: Float32Array): boolean;
  /** Is he on his feet or on the gorilla, so that one can hit him? */
  stands(man: number): boolean;
}

const MOVES = ['idle', 'ready', 'taunt', 'beckon', 'fold', 'walk', 'jog', 'rush', 'flee', 'circleL', 'circleR', 'back', 'jab', 'cross', 'hook', 'kick', 'chop', 'push', 'leap', 'hug', 'pound', 'dangle', 'rise', 'riseFront', 'cower', 'cheer', 'hitChest', 'hitHead'] as const;
type MoveName = (typeof MOVES)[number];
const M = Object.fromEntries(MOVES.map((name, i) => [name, i])) as Record<MoveName, number>;
/** The blows of the men: the motion, when the fist lands, and how much it hurts. */
const BLOWS = [
  { move: M.jab, at: 0.2, hurt: 0.7 },
  { move: M.cross, at: 0.3, hurt: 0.9 },
  { move: M.hook, at: 0.27, hurt: 1.1 },
  { move: M.kick, at: 0.34, hurt: 1.2 },
  { move: M.chop, at: 0.3, hurt: 1.1 },
];
/** From here on his body is in the way of the gorilla's. */
const HULL = 0.62;
/** Men touch him from this far away. */
const REACH = 0.62;

/** How far a place is from the gorilla's body, which is a stick with round ends. `out` gets the way from there to here. */
export function hullAt(x: number, z: number, target: { x: number; z: number; yaw: number }, out: { x: number; z: number }): number {
  const dx = x - target.x;
  const dz = z - target.z;
  const fx = Math.sin(target.yaw);
  const fz = Math.cos(target.yaw);
  const along = clamp(dx * fx + dz * fz, -0.75, 0.75);
  const ox = dx - fx * along;
  const oz = dz - fz * along;
  const far = Math.sqrt(ox * ox + oz * oz) || 1e-4;
  out.x = ox / far;
  out.z = oz / far;
  return far - HULL;
}

export function createCrowd({ bones, moves, joints }: CrowdStuff, roll: Roll, events: Events): Crowd {
  const floats = (): Float32Array => new Float32Array(MEN);
  const [x, y, z, yaw, vx, vz, life, size] = [floats(), floats(), floats(), floats(), floats(), floats(), floats(), floats()];
  const doing = new Uint8Array(MEN);
  const blow = new Int32Array(MEN);
  const hold = new Int8Array(MEN).fill(-1);
  /** How long he has been at it, and how long he wants to go on. */
  const [since, until] = [floats(), floats()];
  /** Where he likes to stand: how far from the gorilla, and on which side. */
  const [ring, side, drift] = [floats(), floats(), floats()];
  /** How long until he dares again. */
  const rest = floats();
  const [mud, flash] = [floats(), floats()];
  const landedBlow = new Uint8Array(MEN);
  const blowKind = new Uint8Array(MEN);
  const turns = new Float32Array(MEN * 4);
  const [fromX, fromY, fromZ] = [floats(), floats(), floats()];

  // ---- Motions

  const book = MOVES.map((name) => {
    const entry = moves.moves[name];
    if (!entry) throw new Error(`No motion called ${name}`);
    return entry;
  });
  const fps = new Float32Array(book.map((entry) => entry.fps ?? moves.fps));
  const starts = new Float32Array(book.map((entry) => entry.start));
  const lasts = new Float32Array(book.map((entry) => entry.frames - 1));
  const loops = new Uint8Array(book.map((entry) => (entry.loop ? 1 : 0)));
  const [now, before] = [new Uint8Array(MEN), new Uint8Array(MEN)];
  const [clock, rate, oldClock, oldRate] = [floats(), floats().fill(1), floats(), floats()];
  /** How far he is from the old motion to the new one, and how fast that goes. */
  const [blend, blendRate] = [floats().fill(1), floats()];
  /** How much of him still lies the way he fell. */
  const limp = floats();

  const play = (i: number, move: number, fade = 0.18, speed = 1, at = 0) => {
    if (now[i] === move && loops[move]) {
      rate[i] = speed;
      return;
    }
    if (blend[i]! > 0.4) {
      before[i] = now[i]!;
      oldClock[i] = clock[i]!;
      oldRate[i] = rate[i]!;
    }
    now[i] = move;
    clock[i] = at;
    rate[i] = speed;
    blend[i] = fade > 0 ? 0 : 1;
    blendRate[i] = fade > 0 ? 1 / fade : 0;
  };
  const length = (move: number): number => lasts[move]! / fps[move]!;
  const row = (move: number, time: number): number => {
    const last = lasts[move]!;
    const frame = time * fps[move]!;
    return starts[move]! + (loops[move] ? frame % last : Math.min(frame, last));
  };

  // ---- Falling

  const rests = new Float32Array(WEIGHTS * 3);
  const unit = moves.size / 32767;
  {
    // The body as it stands in the mesh, for the lengths of its lines.
    const by = Object.fromEntries(bones.map((bone) => [bone.name, bone]));
    const put = (k: number, v: number[]) => rests.set(v, k * 3);
    const part = (a: number[], b: number[], t: number): number[] => a.map((value, k) => mix(value, b[k]!, t));
    put(0, part(by.head!.from, by.head!.to, 0.7));
    (['L', 'R'] as const).forEach((s, n) => {
      put(1 + n * 3, by[`arm${s}`]!.from);
      put(2 + n * 3, by[`fore${s}`]!.from);
      put(3 + n * 3, part(by[`hand${s}`]!.from, by[`hand${s}`]!.to, 0.55));
      put(7 + n * 3, by[`thigh${s}`]!.from);
      put(8 + n * 3, by[`shin${s}`]!.from);
      put(9 + n * 3, by[`foot${s}`]!.from);
    });
  }
  const tumble = createTumble(MEN, bones, rests);
  const stale = new Uint8Array(MEN);
  const middle = new Float32Array(3);
  const lying = { back: false, x: 0, z: 0 };

  /** Puts the weights of his body where his motion has them now. */
  const pose = (i: number) => {
    const from = Math.round(row(now[i]!, clock[i]!)) * WEIGHTS * 3;
    const to = i * WEIGHTS * 3;
    const s = size[i]! * unit;
    const qx = turns[i * 4]!;
    const qy = turns[i * 4 + 1]!;
    const qz = turns[i * 4 + 2]!;
    const qw = turns[i * 4 + 3]!;
    for (let k = 0; k < WEIGHTS * 3; k += 3) {
      const a = joints[from + k]! * s;
      const b = joints[from + k + 1]! * s;
      const c = joints[from + k + 2]! * s;
      const tx = 2 * (qy * c - qz * b);
      const ty = 2 * (qz * a - qx * c);
      const tz = 2 * (qx * b - qy * a);
      tumble.at[to + k] = x[i]! + a + qw * tx + qy * tz - qz * ty;
      tumble.at[to + k + 1] = y[i]! + b + qw * ty + qz * tx - qx * tz;
      tumble.at[to + k + 2] = z[i]! + c + qw * tz + qx * ty - qy * tx;
    }
  };
  const become = (i: number, what: number, seconds = 0) => {
    doing[i] = what;
    since[i] = 0;
    until[i] = seconds;
  };
  const freeHold = (i: number) => {
    if (hold[i]! < 0) return;
    taken[hold[i]!] = 0;
    hold[i] = -1;
  };
  const taken = new Uint8Array(32);
  const isOut = (i: number): void => {
    life[i] = 0;
    crowd.left -= 1;
    events.add(EVENT.out, x[i]!, y[i]! + 1, z[i]!, crowd.left);
  };
  const fall = (i: number, ax: number, ay: number, az: number, spin: number) => {
    const what = doing[i]!;
    const loose = what === DO.fall || what === DO.lie || what === DO.out;
    freeHold(i);
    if (loose) {
      // Who is up in the air already does not fly to the moon.
      tumble.middle(i, middle);
      tumble.push(i, ax, ay * smoothstep(2.2, 0.8, middle[1]!), az, 0.15);
    } else {
      if (what !== DO.held) pose(i);
      tumble.start(i, size[i]!, ax, ay, az, (roll() - 0.5) * spin * 1.4 + az * 0.35, (roll() - 0.5) * spin * 1.6, (roll() - 0.5) * spin * 1.4 - ax * 0.35);
    }
    limp[i] = 1;
    stale[i] = 1;
  };

  // ---- Who is close to whom

  const CELL = 1.25;
  const GRID = 52;
  const heads = new Int16Array(GRID * GRID);
  const nexts = new Int16Array(MEN);
  const cellOf = (at: number): number => clamp(Math.floor(at / CELL) + GRID / 2, 1, GRID - 2);
  const onFoot = (what: number): boolean => what <= DO.strike || what === DO.shove || what === DO.rise || what >= DO.cower || what === DO.flee;

  const out = { x: 0, z: 0 };
  let tick = 0;
  let wave = 1.5;
  /** They have won: whoever is on his feet again joins in. */
  let feast = false;

  const stance = (i: number): number => {
    const r = roll();
    return r < 0.3 ? M.ready : r < 0.5 ? M.idle : r < 0.72 ? M.taunt : r < 0.9 ? M.beckon : M.ready;
  };
  /** Turns him towards a place. */
  const face = (i: number, tx: number, tz: number, step: number) => {
    yaw[i] = turnTo(yaw[i]!, Math.atan2(tx - x[i]!, tz - z[i]!), step);
  };
  /** The speed he wants to have. */
  const [wantX, wantZ] = [floats(), floats()];
  const go = (i: number, dx: number, dz: number, speed: number) => {
    const n = speed / (Math.sqrt(dx * dx + dz * dz) || 1);
    wantX[i] = dx * n;
    wantZ[i] = dz * n;
  };
  const halt = (i: number) => {
    wantX[i] = 0;
    wantZ[i] = 0;
  };

  /** Finds a free hold near him. */
  const places = new Float32Array(3);
  const turnAt = new Float32Array(4);
  const grab = (i: number, target: Target): boolean => {
    let best = -1;
    let score = Infinity;
    const many = crowd.heap ? target.holds : Math.min(target.holds, 14);
    for (let h = 0; h < many; h += 1) {
      if (taken[h]) continue;
      target.holdAt(h, places, 0, turnAt, 0);
      const d = Math.hypot(places[0]! - x[i]!, places[2]! - z[i]!) + roll() * 0.6 + (h >= 14 ? 0.8 : 0);
      if (d < score) {
        score = d;
        best = h;
      }
    }
    if (best < 0 || score > 4.5) return false;
    taken[best] = 1;
    hold[i] = best;
    fromX[i] = x[i]!;
    fromY[i] = y[i]!;
    fromZ[i] = z[i]!;
    become(i, DO.leap, 0.46 + roll() * 0.1);
    play(i, M.leap, 0.1, 1.1);
    return true;
  };

  const think = (i: number, target: Target, dt: number) => {
    const dx = target.x - x[i]!;
    const dz = target.z - z[i]!;
    const far = Math.sqrt(dx * dx + dz * dz) || 1e-4;
    switch (doing[i]) {
      case DO.stand: {
        if (feast) {
          become(i, DO.cheer, roll() * 0.8);
          break;
        }
        // His place moves with the gorilla, so the ring of men does too.
        side[i] = side[i]! + drift[i]! * dt;
        const wide = ring[i]!;
        const tx = target.x + Math.sin(side[i]!) * wide;
        const tz = target.z + Math.cos(side[i]!) * wide;
        const limit = CLEARING - 0.6;
        const r = Math.hypot(tx, tz);
        const s = r > limit ? limit / r : 1;
        let wx = tx * s - x[i]!;
        let wz = tz * s - z[i]!;
        const way = Math.sqrt(wx * wx + wz * wz);
        if (far < 3.4 && target.speed < 9) {
          // Too close for his taste.
          go(i, -dx, -dz, 2.6);
          play(i, M.back, 0.2, 1.6);
        } else if (way > 1.3 || (way > 0.5 && (wantX[i] || wantZ[i]))) {
          if (far < 5 && wx * dx + wz * dz > 0) {
            // The gorilla is in the way: around him.
            const k = Math.sign(wx * dz - wz * dx) || 1;
            wx = wx * 0.3 + (dz * k * way) / far;
            wz = wz * 0.3 - (dx * k * way) / far;
          }
          const speed = clamp(way * 1.1, 1.5, 5.6);
          go(i, wx, wz, speed);
          play(i, speed > 2.5 ? M.jog : M.walk, 0.2, speed > 2.5 ? Math.max(0.78, speed / 6) : clamp(speed / 1.2, 0.8, 1.9));
        } else {
          halt(i);
          if (since[i]! > until[i]! || now[i] === M.jog || now[i] === M.walk || now[i] === M.back) {
            since[i] = 0;
            until[i] = 1.2 + roll() * 3;
            if (roll() < 0.3 && Math.abs(drift[i]!) < 0.01) {
              drift[i] = (roll() < 0.5 ? -1 : 1) * (0.9 / Math.max(wide, 3));
            } else drift[i] = 0;
            play(i, drift[i]! > 0 ? M.circleR : drift[i]! < 0 ? M.circleL : stance(i), 0.25, 0.9 + roll() * 0.25, roll() * 0.8);
          }
          if (drift[i]) go(i, wx, wz, 1.0);
        }
        break;
      }
      case DO.rush: {
        const gap = hullAt(x[i]!, z[i]!, target, out);
        if (target.safe && since[i]! > 0.6) {
          become(i, DO.stand, 0);
          break;
        }
        if (gap < REACH + 0.55) {
          const wants = crowd.heap ? 1 : crowd.clinging < crowd.grip ? RULES.clings : 0;
          if (roll() < wants && grab(i, target)) break;
          if (crowd.heap) {
            halt(i);
            become(i, DO.shove, 1 + roll() * 2);
            play(i, M.push, 0.15, 1.3, roll() * 2);
            break;
          }
          strike(i);
        } else if (gap < 2.2 && crowd.clinging < crowd.grip + (crowd.heap ? 20 : 0) && roll() < (crowd.heap ? 0.7 : RULES.jumps) && grab(i, target)) break;
        else {
          const speed = mix(4.6, 6.2, (i * 0.618) % 1) * (gap > 3 ? 1 : 0.88);
          go(i, dx, dz, speed);
          play(i, gap > 2.5 || now[i] === M.rush ? M.rush : M.jog, 0.16, speed / 6.6);
        }
        if (since[i]! > 7) retreat(i);
        break;
      }
      case DO.shove:
        if (since[i]! > until[i]! || !crowd.heap) retreat(i);
        else if (roll() < 0.25) grab(i, target);
        break;
      case DO.flee: {
        go(i, -dx + Math.sin(side[i]!) * far * 0.5, -dz + Math.cos(side[i]!) * far * 0.5, 5.8);
        play(i, M.flee, 0.15, 0.95);
        if (since[i]! > until[i]! || far > 17) {
          become(i, DO.stand, 0);
          side[i] = Math.atan2(-dx, -dz);
        }
        break;
      }
      case DO.cower:
        halt(i);
        if (since[i]! > until[i]!) become(i, DO.flee, 1 + roll() * 1.6);
        break;
      case DO.cheer: {
        const near = ring[i]! * 0.55 + 0.6;
        if (far > near + 0.5) {
          go(i, dx, dz, 4.2);
          play(i, M.rush, 0.2, 0.8);
        } else {
          halt(i);
          if (now[i] === M.rush || since[i]! > until[i]!) {
            since[i] = 0;
            until[i] = 1.5 + roll() * 2;
            play(i, roll() < 0.7 ? M.cheer : M.taunt, 0.2, 0.9 + roll() * 0.3, roll() * 0.5);
          }
        }
        break;
      }
      default:
    }
  };
  const strike = (i: number) => {
    const kind = Math.floor(roll() * BLOWS.length);
    blowKind[i] = kind;
    landedBlow[i] = 0;
    const move = BLOWS[kind]!.move;
    become(i, DO.strike, length(move) * 0.92);
    // The same blow twice starts again.
    if (now[i] === move) now[i] = M.ready;
    play(i, move, 0.1, 1.05 + roll() * 0.15);
  };
  const retreat = (i: number) => {
    become(i, DO.stand, 0);
    rest[i] = 1.5 + roll() * 3.5;
    drift[i] = 0;
  };

  /** Every few moments some of them, next to each other, find the nerve and run at him together. */
  const lead = (target: Target, dt: number) => {
    wave -= dt;
    if (wave > 0) return;
    let busy = 0;
    for (let i = 0; i < MEN; i += 1) if (doing[i]! >= DO.rush && doing[i]! <= DO.shove) busy += 1;
    const room = (crowd.heap ? 40 : crowd.nerve) - busy;
    wave = crowd.heap ? 0.2 : crowd.pause * (0.5 + roll());
    if (room <= 0 || target.safe) return;
    const from = roll() * TAU;
    const many = crowd.heap ? 14 : Math.min(room, 2 + Math.floor(roll() * 5));
    for (let n = 0; n < many; n += 1) {
      let best = -1;
      let score = Infinity;
      for (let i = 0; i < MEN; i += 1) {
        if (doing[i] !== DO.stand || (rest[i]! > 0 && !crowd.heap)) continue;
        const dx = x[i]! - target.x;
        const dz = z[i]! - target.z;
        const s = Math.hypot(dx, dz) * 0.5 + Math.abs(wrap(Math.atan2(dx, dz) - from)) * 2.5;
        if (s < score) {
          score = s;
          best = i;
        }
      }
      if (best < 0) return;
      become(best, DO.rush);
      if (n === 0 && roll() < 0.6) events.add(EVENT.cry, x[best]!, 1.6, z[best]!, 0.5);
    }
  };

  const crowd: Crowd = {
    doing,
    x,
    y,
    z,
    yaw,
    vx,
    vz,
    life,
    size,
    blow,
    hold,
    tumble,
    left: MEN,
    clinging: 0,
    near: 0,
    nerve: 8,
    grip: 3,
    pause: 1,
    fury: 1,
    heap: false,
    stands: (i) => doing[i] !== DO.out && doing[i] !== DO.held && doing[i] !== DO.fall && doing[i] !== DO.lie,
    knock(i, harm, ax, ay, az, spin = 5) {
      const what = doing[i]!;
      if (what === DO.held) return false;
      const was = life[i]!;
      fall(i, ax, ay, az, spin);
      flash[i] = 1;
      if (what === DO.out) return false;
      const tired = mix(RULES.last.harm, 1, clamp((crowd.left - 1) / (RULES.last.men - 1)));
      life[i] = was - harm * tired * (what === DO.fall ? RULES.falling : 1);
      if (life[i]! <= 0.001) {
        isOut(i);
        become(i, DO.out);
        return true;
      }
      become(i, DO.fall);
      return false;
    },
    take(i, place) {
      freeHold(i);
      if (!tumble.awake[i]) {
        pose(i);
        tumble.start(i, size[i]!, 0, 0, 0, 0, 0, 0);
      }
      tumble.grip(i, place);
      limp[i] = 1;
      become(i, DO.held);
    },
    letGo(i, ax, ay, az, spin) {
      tumble.grip(i, null);
      tumble.start(i, size[i]!, ax, ay, az, (roll() - 0.5) * spin, (roll() - 0.5) * spin, (roll() - 0.5) * spin);
      become(i, life[i]! > 0 ? DO.fall : DO.out);
    },
    squeeze(i, harm) {
      if (life[i]! <= 0) return false;
      life[i] = life[i]! - harm;
      if (life[i]! > 0.001) return false;
      isOut(i);
      if (doing[i] !== DO.held) become(i, DO.out);
      return true;
    },
    scare(cx, cz, range) {
      for (let i = 0; i < MEN; i += 1) {
        const what = doing[i]!;
        if (!onFoot(what) || what === DO.rise || what === DO.cheer) continue;
        const d = Math.hypot(x[i]! - cx, z[i]! - cz);
        if (d > range) continue;
        become(i, DO.cower, 0.5 + roll() * 1.1);
        halt(i);
        play(i, M.cower, 0.16, 1, roll());
      }
    },
    cheer() {
      feast = true;
      for (let i = 0; i < MEN; i += 1) {
        freeHold(i);
        if (onFoot(doing[i]!) || doing[i] === DO.cling || doing[i] === DO.leap) {
          y[i] = 0;
          become(i, DO.cheer, roll() * 0.8);
        }
      }
    },
    gather() {
      for (let i = 0; i < MEN; i += 1) {
        freeHold(i);
        tumble.grip(i, null);
        tumble.sleep(i);
        // The same step around for each man gives a ring without gaps and without rows.
        side[i] = (i * 2.39996) % TAU;
        ring[i] = 6.2 + 7.5 * Math.sqrt((i + 0.5) / MEN) + roll() * 1.5;
        x[i] = Math.sin(side[i]!) * (ring[i]! + 2.5);
        z[i] = Math.cos(side[i]!) * (ring[i]! + 2.5);
        y[i] = 0;
        yaw[i] = Math.atan2(-x[i]!, -z[i]!) + (roll() - 0.5) * 0.3;
        vx[i] = vz[i] = 0;
        // Many are out after a blow or two. A few big ones get up again and again.
        const strong = roll() ** RULES.weak;
        life[i] = mix(RULES.tough[0]!, RULES.tough[1]!, strong);
        size[i] = 0.93 + roll() * 0.07 + strong * 0.09;
        mud[i] = flash[i] = limp[i] = 0;
        rest[i] = roll() * 2;
        drift[i] = 0;
        blow[i] = 0;
        become(i, DO.stand, roll() * 2.5);
        halt(i);
        now[i] = stance(i);
        if (roll() < 0.12) now[i] = M.fold;
        clock[i] = roll() * 2;
        rate[i] = 0.85 + roll() * 0.3;
        blend[i] = 1;
      }
      Object.assign(crowd, { left: MEN, clinging: 0, near: 0, heap: false, nerve: 8, grip: 3, pause: 1, fury: 1 });
      feast = false;
      wave = 1.2;
      tick = 0;
    },
    step(dt, target) {
      tick += 1;
      lead(target, dt);
      heads.fill(-1);
      for (let i = 0; i < MEN; i += 1) {
        if (!onFoot(doing[i]!)) continue;
        const cell = cellOf(z[i]!) * GRID + cellOf(x[i]!);
        nexts[i] = heads[cell]!;
        heads[cell] = i;
      }
      let clinging = 0;
      let near = 0;
      const ease = follow(7, dt);
      for (let i = 0; i < MEN; i += 1) {
        const what = doing[i]!;
        if (flash[i]! > 0) flash[i] = Math.max(0, flash[i]! - dt * 6);
        if (what === DO.out) continue;
        since[i] = since[i]! + dt;
        if (rest[i]! > 0) rest[i] = rest[i]! - dt;
        // Motions go on.
        clock[i] = clock[i]! + dt * rate[i]!;
        if (blend[i]! < 1) {
          oldClock[i] = oldClock[i]! + dt * oldRate[i]!;
          blend[i] = Math.min(1, blend[i]! + dt * blendRate[i]!);
        }
        if (what === DO.held) continue;
        if (what === DO.fall) {
          if (!tumble.awake[i]) {
            mud[i] = Math.min(0.46, mud[i]! + 0.11);
            tumble.middle(i, middle);
            x[i] = middle[0]!;
            z[i] = middle[2]!;
            become(i, DO.lie, 0.35 + roll() * 1.6 * (1.3 - Math.min(1, life[i]!)));
          }
          continue;
        }
        if (what === DO.lie) {
          if (since[i]! > until[i]!) getUp(i);
          continue;
        }
        if (what === DO.rise) {
          limp[i] = Math.max(0, 1 - since[i]! / 0.34);
          if (since[i]! > until[i]!) {
            limp[i] = 0;
            if (life[i]! < 0.35 && roll() < 0.35) become(i, DO.flee, 1 + roll() * 2);
            else retreat(i);
          }
          continue;
        }
        if (what === DO.leap) {
          const t = Math.min(1, since[i]! / until[i]!);
          target.holdAt(hold[i]!, places, 0, turnAt, 0);
          const s = t * t * (3 - 2 * t);
          x[i] = mix(fromX[i]!, places[0]!, s);
          y[i] = mix(fromY[i]!, Math.max(0, places[1]!), s) + Math.sin(t * Math.PI) * 0.35;
          z[i] = mix(fromZ[i]!, places[2]!, s);
          axisQuat(turns, i * 4, 0, 1, 0, yaw[i]!);
          mixQuat(turns, i * 4, turns, i * 4, turnAt, 0, smoothstep(0.35, 1, t));
          if (t >= 1) {
            become(i, DO.cling, 9 + roll() * 6);
            play(i, roll() < 0.45 ? M.pound : M.hug, 0.14, 0.9 + roll() * 0.3, roll() * 0.7);
            landedBlow[i] = 0;
          }
          clinging += 1;
          continue;
        }
        if (what === DO.cling) {
          clinging += 1;
          target.holdAt(hold[i]!, places, 0, turnAt, 0);
          x[i] = places[0]!;
          // Who holds on far down has his feet on the ground, not in it.
          y[i] = Math.max(0, places[1]!);
          z[i] = places[2]!;
          turns.set(turnAt, i * 4);
          // Twice a second he does something nasty.
          if (since[i]! > (landedBlow[i]! + 1) * 0.5) {
            landedBlow[i] = landedBlow[i]! + 1;
            target.hurt(RULES.bite * crowd.fury, x[i]!, y[i]! + 1.2, z[i]!);
          }
          if (since[i]! > until[i]! && !crowd.heap) {
            crowd.knock(i, 0, (roll() - 0.5) * 3, 1.5, (roll() - 0.5) * 3, 2);
          }
          continue;
        }
        if ((i + tick) % 6 === 0) think(i, target, dt * 6);
        if (doing[i] === DO.strike) {
          const { at, hurt } = BLOWS[blowKind[i]!]!;
          face(i, target.x, target.z, dt * 8);
          const gap = hullAt(x[i]!, z[i]!, target, out);
          // He hits out of the run, and stands when he is there.
          if (gap < REACH) halt(i);
          else go(i, -out.x, -out.z, 3.4);
          if (!landedBlow[i] && since[i]! > at) {
            landedBlow[i] = 1;
            if (gap < REACH + 0.5) target.hurt(hurt * RULES.punch * crowd.fury, x[i]! - out.x * 0.5, 1.2, z[i]! - out.z * 0.5);
          }
          if (since[i]! > until[i]!) {
            if (gap > REACH + 0.5) become(i, DO.rush);
            else if (roll() < 0.68 && !target.safe) strike(i);
            else retreat(i);
          }
        }
        // Legs.
        vx[i] = vx[i]! + (wantX[i]! - vx[i]!) * ease;
        vz[i] = vz[i]! + (wantZ[i]! - vz[i]!) * ease;
        let nx = x[i]! + vx[i]! * dt;
        let nz = z[i]! + vz[i]! * dt;
        // Nobody stands inside another man. Half of them look each time.
        if ((i + tick) % 2 === 0) {
          const cx = cellOf(nx);
          const cz = cellOf(nz);
          for (let gz = cz - 1; gz <= cz + 1; gz += 1) {
            for (let gx = cx - 1; gx <= cx + 1; gx += 1) {
              for (let other = heads[gz * GRID + gx]!; other >= 0; other = nexts[other]!) {
                if (other === i) continue;
                const dx = nx - x[other]!;
                const dz = nz - z[other]!;
                const d = dx * dx + dz * dz;
                if (d > 0.47 || d < 1e-6) continue;
                const far = Math.sqrt(d);
                const much = ((0.686 - far) / far) * 0.3;
                nx += dx * much;
                nz += dz * much;
              }
            }
          }
        }
        const gap = hullAt(nx, nz, target, out);
        const room = doing[i] === DO.cheer ? 0.5 : 0.3;
        if (gap < room) {
          nx += out.x * (room - gap) * 0.5;
          nz += out.z * (room - gap) * 0.5;
        }
        if (crowd.heap) {
          // Nobody stands between his face and the eye.
          const fx = Math.sin(target.yaw);
          const fz = Math.cos(target.yaw);
          const before = (nx - target.x) * fx + (nz - target.z) * fz;
          const beside = (nx - target.x) * fz - (nz - target.z) * fx;
          if (before > 0.4 && before < 7 && Math.abs(beside) < 0.9 + before * 0.5) {
            const k = (beside < 0 ? -1 : 1) * dt * 4.5;
            nx += fz * k;
            nz -= fx * k;
          }
        }
        if (Math.abs(nx - target.x) + Math.abs(nz - target.z) < 7) near += 1;
        const far = nx * nx + nz * nz;
        if (far > CLEARING * CLEARING) {
          // Who was thrown into the plants comes back on his own feet.
          const r = Math.sqrt(far);
          const s = Math.max(CLEARING, r - dt * 4) / r;
          nx *= s;
          nz *= s;
        }
        x[i] = nx;
        z[i] = nz;
        const fast = vx[i]! * vx[i]! + vz[i]! * vz[i]!;
        const act = doing[i]!;
        if (act === DO.flee || (fast > 5 && now[i] !== M.back)) face(i, nx + vx[i]!, nz + vz[i]!, dt * 9);
        else if (now[i] === M.circleR || now[i] === M.circleL) {
          // His legs go sideways around the gorilla. The chest in this motion is turned to the middle.
          const way = now[i] === M.circleR ? 1.9 : -1.9;
          yaw[i] = turnTo(yaw[i]!, Math.atan2(nx - target.x, nz - target.z) + way, dt * 6);
        }
        else if (act !== DO.cower) face(i, target.x, target.z, dt * 7);
        axisQuat(turns, i * 4, 0, 1, 0, yaw[i]!);
      }
      crowd.clinging = clinging;
      crowd.near = near + clinging;
    },
    draw(state, loose) {
      let any = false;
      for (let i = 0; i < MEN; i += 1) {
        const at = i * DRAWN;
        const what = doing[i]!;
        const o = i * BONE_ROWS;
        state[at + 3] = size[i]!;
        if (what === DO.fall || what === DO.lie || what === DO.out || what === DO.held) {
          if (tumble.awake[i] || stale[i]) {
            tumble.middle(i, middle);
            x[i] = middle[0]!;
            y[i] = 0;
            z[i] = middle[2]!;
            tumble.rows(i, size[i]!, loose, o, middle[0]!, middle[1]!, middle[2]!, 0);
            state[at] = middle[0]!;
            state[at + 1] = middle[1]!;
            state[at + 2] = middle[2]!;
            any = true;
            if (!tumble.awake[i]) stale[i] = 0;
          }
          state[at + 4] = state[at + 5] = state[at + 6] = 0;
          state[at + 7] = 1;
          state[at + 11] = 1;
        } else {
          state[at] = x[i]!;
          state[at + 1] = y[i]!;
          state[at + 2] = z[i]!;
          for (let k = 0; k < 4; k += 1) state[at + 4 + k] = turns[i * 4 + k]!;
          state[at + 11] = limp[i]! * limp[i]! * (3 - 2 * limp[i]!);
          if (stale[i]) {
            // He gets up: from now on his bones are seen from where he will stand.
            tumble.rows(i, size[i]!, loose, o, x[i]!, 0, z[i]!, yaw[i]!);
            stale[i] = 0;
            any = true;
          }
        }
        state[at + 8] = row(before[i]!, oldClock[i]!);
        state[at + 9] = row(now[i]!, clock[i]!);
        state[at + 10] = blend[i]! * blend[i]! * (3 - 2 * blend[i]!);
        state[at + 12] = mud[i]!;
        state[at + 13] = 1 + flash[i]! * 0.9;
      }
      return any;
    },
  };

  /** From the ground to his feet, from the side that he lies on. */
  const getUp = (i: number) => {
    tumble.lies(i, lying);
    tumble.middle(i, middle);
    const move = lying.back ? M.rise : M.riseFront;
    const entry = book[move]!;
    // On his back he has his head behind him, on his belly in front of him.
    yaw[i] = lying.back ? Math.atan2(-lying.x, -lying.z) : Math.atan2(lying.x, lying.z);
    const [hx, , hz] = entry.hips!;
    const sin = Math.sin(yaw[i]!);
    const cos = Math.cos(yaw[i]!);
    x[i] = middle[0]! - (hx * cos + hz * sin) * size[i]!;
    z[i] = middle[2]! - (hz * cos - hx * sin) * size[i]!;
    y[i] = 0;
    vx[i] = vz[i] = 0;
    halt(i);
    axisQuat(turns, i * 4, 0, 1, 0, yaw[i]!);
    tumble.sleep(i);
    const quick = 1.05 + roll() * 0.35;
    blend[i] = 1;
    play(i, move, 0, quick);
    become(i, DO.rise, (length(move) * 0.96) / quick);
    limp[i] = 1;
    stale[i] = 1;
  };
  return crowd;
}
