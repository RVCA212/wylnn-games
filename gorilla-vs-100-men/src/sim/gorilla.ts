/**
 * The gorilla: how he runs and turns, what his blows do, and how his body shows it. He belongs to the player.
 */
import { clamp, follow, mix, smoothstep, turnTo, wrap, type Roll } from '../math/numbers';
import { BONE, FOOT, HAND, POSE, createApe, type Ape, type ApeNotes } from './ape';
import { CLEARING, DO, MEN, hullAt, type Crowd, type Target } from './crowd';
import { EVENT, type Events } from './events';
import { ALERT, CARRY, MOTIONS, breathe, gallop, mixPose, sample, strides, type MotionName } from './poses';
import { RULES } from './rules';
import { GRAVITY, WEIGHTS } from './tumble';

/** What the player wants. The stick is a way in the clearing, not on the screen. */
export interface Wish {
  x: number;
  z: number;
  swipe: boolean;
  slam: boolean;
  grab: boolean;
  charge: boolean;
  roar: boolean;
}

export const TOP = 6.7;
/** Which way he looks with the sun in his face, as a turn. The sun itself is in render/look.ts. */
const LIT = 0.86;
const { swipe: SWIPE, slam: SLAM, charge: CHARGE, grab: GRAB, throw: THROW, roar: ROAR, burst: BURST } = RULES;

type Act = MotionName | 'none' | 'charge';

export interface Gorilla extends Target {
  ape: Ape;
  y: number;
  vx: number;
  vz: number;
  /** From 1 down to 0. */
  health: number;
  /** Fills up with every man who is out. Full, he can roar. */
  anger: number;
  /** Seconds of rage that are left. */
  rage: number;
  act: Act;
  /** Seconds since the act began. */
  time: number;
  /** Seconds until he can slam, or charge, again, and the most of that. */
  slamRest: number;
  chargeRest: number;
  /** The man in his right hand, or -1. */
  held: number;
  /** How far he is out of the heap, from 0 to 1, and how long he has been under it. */
  free: number;
  buried: number;
  /** How wide his mouth is open. */
  jaw: number;
  /** Where the fur is blown to. */
  swing: { x: number; y: number; z: number };
  /** x, y, z and size of balls that bodies do not fall through. */
  hulls: Float32Array;
  /** One pull at the men who hold him down. */
  tug(): void;
  /** Starts a motion that the player has no say in. */
  show(act: MotionName): void;
  reset(): void;
  step(dt: number, wish: Wish): void;
  /** Works out the bones for the picture. */
  pose(): void;
}

type Arrow = [number, number, number];
const unit = (v: Arrow): Arrow => {
  const n = Math.hypot(...v);
  return [v[0] / n, v[1] / n, v[2] / n];
};
/** The shoulders and hips of a man in his fist: how far they are from the middle of the grip, up and to the side. */
const GRIPPED = [
  [1, 0.3, 0.17],
  [4, 0.3, -0.17],
  [7, -0.18, 0.09],
  [10, -0.18, -0.09],
] as const;

export interface Told {
  /** For a moment everything nearly stands still. */
  freeze(seconds: number): void;
  /** Everything goes slowly for a while. */
  slow(seconds: number, much: number): void;
}

export function createGorilla(notes: ApeNotes, crowd: Crowd, roll: Roll, events: Events, told: Told): Gorilla {
  const ape = createApe(notes);
  const pose = new Float32Array(POSE.size);
  const run = new Float32Array(POSE.size);
  const acting = new Float32Array(POSE.size);
  const before = new Float32Array(ALERT);
  let phase = 0;
  let running = 0;
  let time = 0;
  let blows = 0;
  let left = false;
  let asked: 'none' | 'swipe' | 'slam' | 'grab' | 'charge' | 'roar' = 'none';
  let askedFor = 0;
  /** Is the button for it still down? */
  let gripping = false;
  let swept = 0;
  let struck = 0;
  let done = false;
  let aim = 0;
  let lunge = 0;
  let sinceHeap = RULES.heap.free;
  let sinceHurt = 9;
  let carrying = 0;
  let lean = 0;
  let turnSpeed = 0;
  let fade = 0;
  let beatAt = 0;
  /** How long until he pushes the next man aside who lies in his way. */
  let nudge = 0;
  /** Jolts that come from blows and landings: how far he is out of place, and how fast that goes. */
  const jolt = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 };
  const gripped = new Float32Array(WEIGHTS * 3);
  const spot = new Float32Array(3);
  // The grip of his right hand in the mesh: the way of the fingers, the way to the thumb, and the middle between them.
  const wrist = notes.bones[BONE.arms[1] + 2]!.from;
  const knuckles = notes.bones[BONE.arms[1] + 3]!.from;
  const palm: Arrow = [-notes.palm[0], notes.palm[1], notes.palm[2]];
  const fingers = unit([knuckles[0] - wrist[0], knuckles[1] - wrist[1], knuckles[2] - wrist[2]]);
  const thumb = unit([fingers[1] * palm[2] - fingers[2] * palm[1], fingers[2] * palm[0] - fingers[0] * palm[2], fingers[0] * palm[1] - fingers[1] * palm[0]]);
  const middle: Arrow = [knuckles[0] + palm[0] * 0.17, knuckles[1] + palm[1] * 0.17, knuckles[2] + palm[2] * 0.17];
  const way = { x: 0, z: 0 };
  const flying: { man: number; blow: number }[] = [];

  /** Hands and feet that stand on the ground stay there, until they have to make a step. */
  const limbs = [0, 1, 2, 3].map((k) => ({ on: false, x: 0, z: 0, fromX: 0, fromZ: 0, t: 1, hand: k < 2, pose: k < 2 ? POSE.hands[k]! : POSE.feet[k - 2]!, joint: (k < 2 ? BONE.arms[k]! : BONE.legs[k - 2]!) + 2 }));

  const gorilla: Gorilla = {
    ape,
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    vx: 0,
    vz: 0,
    speed: 0,
    safe: false,
    health: 1,
    anger: 0,
    rage: 0,
    act: 'none',
    time: 0,
    slamRest: 0,
    chargeRest: 0,
    held: -1,
    free: 0,
    buried: 0,
    jaw: 0,
    swing: { x: 0, y: 0, z: 0 },
    hulls: new Float32Array(20),
    holds: ape.holds,
    holdAt: ape.holdAt,
    hurt(much, x, y, z) {
      if (gorilla.health <= 0 || gorilla.safe) return;
      gorilla.health = Math.max(0, gorilla.health - much * (gorilla.rage > 0 ? RULES.rage.hard : 1));
      gorilla.anger = Math.min(1, gorilla.anger + much * 0.5);
      sinceHurt = 0;
      const dx = gorilla.x - x;
      const dz = gorilla.z - z;
      const far = Math.hypot(dx, dz) || 1;
      jolt.vx += (dx / far) * 0.5;
      jolt.vz += (dz / far) * 0.5;
      events.add(EVENT.punch, x, y, z, much);
    },
    tug() {
      if (gorilla.act !== 'buried') return;
      gorilla.free += 0.085;
      jolt.vx += (roll() - 0.5) * 3;
      jolt.vy += 0.6;
      jolt.vz += (roll() - 0.5) * 3;
      events.add(EVENT.tug, gorilla.x, 1, gorilla.z);
    },
    show(act) {
      begin(act);
    },
    reset() {
      Object.assign(gorilla, { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, speed: 0, safe: false, health: 1, anger: 0, rage: 0, act: 'none', time: 0, slamRest: 0, chargeRest: 0, held: -1, free: 0, buried: 0, jaw: 0 });
      Object.assign(gorilla.swing, { x: 0, y: 0, z: 0 });
      Object.assign(jolt, { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 });
      asked = 'none';
      left = done = gripping = false;
      phase = running = time = blows = askedFor = swept = struck = aim = lunge = carrying = lean = turnSpeed = fade = beatAt = nudge = 0;
      sinceHeap = RULES.heap.free - RULES.heap.first;
      sinceHurt = 9;
      flying.length = 0;
      before.set(ALERT);
      for (const limb of limbs) Object.assign(limb, { on: false, x: 0, z: 0, fromX: 0, fromZ: 0, t: 1 });
      // His hands start from here, and not from where the last fight ended.
      ape.solve(before, 0, 0, 0, 0);
    },
    step(dt, wish) {
      time += dt;
      gorilla.time += dt;
      gorilla.slamRest = Math.max(0, gorilla.slamRest - dt);
      gorilla.chargeRest = Math.max(0, gorilla.chargeRest - dt);
      gorilla.rage = Math.max(0, gorilla.rage - dt);
      sinceHeap += dt;
      sinceHurt += dt;
      fade = Math.min(1, fade + dt / 0.11);
      hear(wish, dt);
      const stick = Math.min(1, Math.hypot(wish.x, wish.z));
      act(dt, wish, stick);
      legs(dt, wish, stick);
      tumbling();
      if (gorilla.held >= 0) count(crowd.squeeze(gorilla.held, GRAB.squeeze * dt));
      // Springs take the jolts back.
      for (const axis of ['x', 'y', 'z'] as const) {
        const v = `v${axis}` as const;
        jolt[v] += (-jolt[axis] * 190 - jolt[v] * 15) * dt;
        jolt[axis] = clamp(jolt[axis] + jolt[v] * dt, -0.28, 0.28);
      }
      carrying += ((gorilla.held >= 0 && gorilla.act !== 'grab' ? 1 : 0) - carrying) * follow(14, dt);
    },
    pose: () => pictured(),
  };

  // ---- What he does

  const begin = (act: Act) => {
    before.set(pose);
    fade = 0;
    gorilla.act = act;
    gorilla.time = 0;
    blows += 1;
    done = false;
    swept = struck = 0;
    lunge = 0;
    beatAt = 0;
  };
  const end = () => {
    before.set(pose);
    fade = 0;
    gorilla.act = 'none';
    gorilla.time = 0;
  };

  /**
   * The player may press a moment too early: he gets what he wants as soon as it goes. The large button is often held down all
   * the time, so it never takes the place of another wish, and that one does not have to wait for the end of the swing.
   */
  const hear = (wish: Wish, dt: number) => {
    askedFor -= dt;
    // One press is for one thing: who grabs a man does not throw him with the same press.
    const grab = wish.grab && (!gripping || asked === 'grab');
    gripping = wish.grab;
    const next =
      wish.roar && gorilla.anger >= 1 ? 'roar' :
      wish.slam && gorilla.slamRest < 0.3 ? 'slam' :
      wish.charge && gorilla.chargeRest < 0.3 ? 'charge' :
      grab ? 'grab' :
      wish.swipe ? 'swipe' : 'none';
    if (next !== 'none' && (next !== 'swipe' || asked === 'swipe' || askedFor < 0)) {
      asked = next;
      askedFor = next === 'swipe' ? 0.32 : 0.6;
    } else if (askedFor < 0) asked = 'none';
    if (asked === 'none' || gorilla.health <= 0) return;
    const { act, time: t } = gorilla;
    const ready =
      act === 'none' ||
      ((act === 'swipeL' || act === 'swipeR') && t > (asked === 'swipe' ? SWIPE.next : SWIPE.to + 0.03)) ||
      (act === 'slam' && t > SLAM.next) ||
      (act === 'grab' && t > GRAB.next) ||
      (act === 'throw' && t > THROW.next) ||
      (act === 'roar' && t > ROAR.next) ||
      (act === 'burst' && t > BURST.next) ||
      (act === 'charge' && t > 0.25 && asked !== 'charge');
    if (!ready) return;
    const what = asked;
    if (what === 'slam' && gorilla.slamRest > 0) return;
    if (what === 'charge' && gorilla.chargeRest > 0) return;
    if (what === 'roar' && gorilla.anger < 1) return;
    asked = 'none';
    const stick = Math.hypot(wish.x, wish.z);
    const toward = stick > 0.3 ? Math.atan2(wish.x, wish.z) : gorilla.yaw;
    if (what === 'swipe') {
      const target = seek(toward, 4.6, stick > 0.3 ? 0.9 : 1.9);
      aim = target.yaw;
      begin(left ? 'swipeL' : 'swipeR');
      left = gorilla.held >= 0 ? false : !left;
      lunge = clamp(target.far - 1.9, 0, 2.2);
      swept = -1;
    } else if (what === 'slam') {
      const target = seek(toward, 8, stick > 0.3 ? 0.7 : 1.4, true);
      aim = target.yaw;
      begin('slam');
      lunge = clamp(target.far - 1.1, 0.4, 5.2);
      gorilla.slamRest = SLAM.rest * (gorilla.rage > 0 ? 0.5 : 1);
    } else if (what === 'grab') {
      if (gorilla.held >= 0) {
        // If nobody is there, then at somebody anywhere else.
        aim = seek(toward, 18, stick > 0.3 ? 0.5 : 0.9, true).yaw;
        if (found.man < 0) aim = seek(toward, 18, 4, true).yaw;
        begin('throw');
      } else {
        const target = seek(toward, 4.6, stick > 0.3 ? 0.9 : 1.7);
        aim = target.yaw;
        begin('grab');
        lunge = clamp(target.far - 1.7, 0, 2.4);
      }
    } else if (what === 'charge') {
      aim = stick > 0.3 ? toward : seek(toward, 14, 0.6, true).yaw;
      begin('charge');
      gorilla.chargeRest = CHARGE.rest * (gorilla.rage > 0 ? 0.5 : 1);
      events.add(EVENT.charge, gorilla.x, 1, gorilla.z);
    } else {
      begin('roar');
      aim = gorilla.yaw;
      gorilla.anger = 0;
    }
  };

  /** Looks for men in a direction: where most of them are, or the nearest. */
  const found = { yaw: 0, far: 0, man: -1 };
  const seek = (toward: number, range: number, wide: number, crowdly = false): typeof found => {
    found.yaw = toward;
    found.far = crowdly ? range * 0.4 : 0;
    found.man = -1;
    let best = -Infinity;
    for (let i = 0; i < MEN; i += 1) {
      if (!crowd.stands(i) || crowd.doing[i] === DO.cling || crowd.doing[i] === DO.leap) continue;
      const dx = crowd.x[i]! - gorilla.x;
      const dz = crowd.z[i]! - gorilla.z;
      const far = Math.sqrt(dx * dx + dz * dz);
      if (far > range) continue;
      const yaw = Math.atan2(dx, dz);
      const off = Math.abs(wrap(yaw - toward));
      if (off > wide) continue;
      let score = -far - off * 1.6;
      if (crowdly) {
        // Who has many others around him is worth more.
        let near = 0;
        for (let k = i % 3; k < MEN; k += 3) if (crowd.stands(k) && (crowd.x[k]! - crowd.x[i]!) ** 2 + (crowd.z[k]! - crowd.z[i]!) ** 2 < 9) near += 1;
        score = near * 1.3 - Math.abs(far - range * 0.45) * 0.5 - off * 2;
      }
      if (score > best) {
        best = score;
        found.man = i;
        found.yaw = yaw;
        found.far = far;
      }
    }
    return found;
  };

  const strength = (): number => (gorilla.rage > 0 ? RULES.rage.strong : 1);
  /** Men fly off his back. */
  const shake = (chance: number, harm: number, power: number) => {
    for (let i = 0; i < MEN; i += 1) {
      const what = crowd.doing[i];
      if ((what !== DO.cling && what !== DO.leap) || roll() > chance) continue;
      const dx = crowd.x[i]! - gorilla.x;
      const dz = crowd.z[i]! - gorilla.z;
      const far = Math.hypot(dx, dz) || 1;
      const out = count(crowd.knock(i, harm, (dx / far) * power + gorilla.vx * 0.4, power * (0.45 + roll() * 0.3), (dz / far) * power + gorilla.vz * 0.4, 9));
      events.add(EVENT.hit, crowd.x[i]!, crowd.y[i]! + 1, crowd.z[i]!, out ? 1 : 0.5);
    }
  };
  /** Every man who is out makes him angrier, and that does him good. */
  const count = (out: boolean): boolean => {
    if (out && gorilla.health > 0) {
      if (gorilla.rage <= 0) gorilla.anger = Math.min(1, gorilla.anger + RULES.anger);
      gorilla.health = Math.min(1, gorilla.health + RULES.heart);
    }
    return out;
  };

  const act = (dt: number, wish: Wish, stick: number) => {
    const t = gorilla.time;
    const was = t - dt;
    switch (gorilla.act) {
      case 'swipeL':
      case 'swipeR': {
        gorilla.yaw = turnTo(gorilla.yaw, aim, dt * (t < SWIPE.to ? 13 : 2));
        if (was <= 0.1 && t > 0.1) events.add(EVENT.swing, gorilla.x, 1.3, gorilla.z, 1);
        if (t > SWIPE.from && t < SWIPE.to + dt) swipe(gorilla.act === 'swipeR' ? 1 : -1, clamp((t - SWIPE.from) / (SWIPE.to - SWIPE.from)));
        if (t > MOTIONS.swipeR.seconds) end();
        break;
      }
      case 'slam': {
        gorilla.yaw = turnTo(gorilla.yaw, aim, dt * (t < SLAM.hit ? 9 : 0));
        const s = clamp((t - SLAM.rise) / (SLAM.hit - SLAM.rise));
        gorilla.y = 4 * SLAM.high * s * (1 - s);
        if (was <= SLAM.rise && t > SLAM.rise) events.add(EVENT.swing, gorilla.x, 2, gorilla.z, 1.6);
        if (!done && t > SLAM.hit) {
          done = true;
          gorilla.y = 0;
          slam();
        }
        if (t > MOTIONS.slam.seconds) end();
        break;
      }
      case 'grab': {
        gorilla.yaw = turnTo(gorilla.yaw, aim, dt * (t < GRAB.at ? 13 : 1));
        if (!done && t > GRAB.at) {
          done = true;
          grasp();
        }
        if (t > MOTIONS.grab.seconds) end();
        break;
      }
      case 'throw': {
        gorilla.yaw = turnTo(gorilla.yaw, aim, dt * (t < THROW.at ? 12 : 1));
        if (was <= 0.24 && t > 0.24) events.add(EVENT.swing, gorilla.x, 2, gorilla.z, 1.3);
        if (!done && t > THROW.at) {
          done = true;
          hurl();
        }
        if (t > MOTIONS.throw.seconds) end();
        break;
      }
      case 'charge': {
        if (stick > 0.3) aim = turnTo(aim, Math.atan2(wish.x, wish.z), dt * 2.2);
        gorilla.yaw = turnTo(gorilla.yaw, aim, dt * 12);
        if (t > 0.08) bump(1.0, CHARGE.harm * strength(), 7.5);
        if (t > CHARGE.seconds) end();
        break;
      }
      case 'roar': {
        if (!done && t > ROAR.at) {
          done = true;
          events.add(EVENT.roar, gorilla.x, 2.4, gorilla.z, 1);
          gorilla.rage = ROAR.seconds;
          gorilla.health = Math.min(1, gorilla.health + ROAR.heals);
          shake(1, 0.3, 8);
          blast(gorilla.x, gorilla.z, ROAR.near, 0.25, 5.5, 2.5);
          crowd.scare(gorilla.x, gorilla.z, ROAR.scares);
        }
        drum(t, 1.2, 6, 0.1);
        if (t > MOTIONS.roar.seconds) end();
        break;
      }
      case 'triumph':
        // With the sun in his face.
        gorilla.yaw = turnTo(gorilla.yaw, LIT + clamp(wrap(gorilla.yaw - LIT), -0.35, 0.35), dt * 1.7);
        if (!done && t > 0.55) {
          done = true;
          events.add(EVENT.roar, gorilla.x, 2.4, gorilla.z, 1.2);
        }
        if (was <= 3.15 && t > 3.15) events.add(EVENT.roar, gorilla.x, 2.4, gorilla.z, 1.1);
        drum(t, 1.72, 12, 0.105);
        drum(t, 4.25, 10, 0.105);
        break;
      case 'buried': {
        gorilla.buried += dt;
        gorilla.free = clamp(gorilla.free + dt * (gorilla.buried > 5 ? 0.25 : 0.03) - dt * 0.07 * (gorilla.free > 0.02 ? 1 : 0));
        if (gorilla.free >= 1 || (crowd.clinging < 2 && gorilla.buried > 1.2)) {
          begin('burst');
          crowd.heap = false;
          told.slow(1.0, 0.35);
        }
        break;
      }
      case 'burst': {
        if (!done && t > BURST.at) {
          done = true;
          sinceHeap = 0;
          events.add(EVENT.burst, gorilla.x, 1.2, gorilla.z, 1);
          events.add(EVENT.roar, gorilla.x, 2.4, gorilla.z, 1.2);
          shake(1, BURST.harm, 11);
          blast(gorilla.x, gorilla.z, BURST.reach, BURST.harm * 0.8, 8, 3.5);
        }
        if (t > MOTIONS.burst.seconds) end();
        break;
      }
      case 'fall':
        if (was <= 1.35 && t > 1.35) events.add(EVENT.slam, gorilla.x, 0, gorilla.z, 0.25);
        if (was <= 2.3 && t > 2.3) events.add(EVENT.slam, gorilla.x, 0, gorilla.z, 0.6);
        break;
      default:
    }
    if (gorilla.act !== 'slam') gorilla.y = 0;
    // Too many men on his back: down he goes.
    const busy = gorilla.act === 'slam' || gorilla.act === 'roar' || gorilla.act === 'burst' || gorilla.act === 'buried' || gorilla.act === 'charge' || gorilla.act === 'triumph' || gorilla.act === 'fall';
    if (!busy && crowd.clinging >= RULES.heap.men && sinceHeap > RULES.heap.free && gorilla.rage <= 0 && gorilla.health > 0) {
      if (gorilla.held >= 0) drop();
      begin('buried');
      gorilla.free = 0;
      gorilla.buried = 0;
      crowd.heap = true;
      events.add(EVENT.heap, gorilla.x, 1, gorilla.z, 1);
    }
  };

  const drum = (t: number, from: number, times: number, each: number) => {
    while (beatAt < 1000 && t > from + beatAt * each && beatAt < times) {
      beatAt += 1;
      events.add(EVENT.beat, gorilla.x, 1.6, gorilla.z, 1);
    }
    if (beatAt >= times && t > from + times * each + 0.3) beatAt = 0;
  };

  /** The arm sweeps over an angle. Everybody it passes flies. `turn` is 1 when it goes to his left. */
  const swipe = (turn: number, part: number) => {
    const from = swept < 0 ? -SWIPE.back - 0.2 : mix(-SWIPE.back, SWIPE.front, swept);
    const to = mix(-SWIPE.back, SWIPE.front, part);
    swept = part;
    const reach = SWIPE.reach + (gorilla.rage > 0 ? 0.5 : 0) + (gorilla.held >= 0 ? 0.8 : 0);
    let many = 0;
    for (let i = 0; i < MEN; i += 1) {
      const what = crowd.doing[i]!;
      if (crowd.blow[i] === blows || what === DO.out || what === DO.held || what === DO.cling || what === DO.lie) continue;
      const dx = crowd.x[i]! - gorilla.x;
      const dz = crowd.z[i]! - gorilla.z;
      const far = Math.sqrt(dx * dx + dz * dz);
      if (far > reach) continue;
      const angle = wrap(Math.atan2(dx, dz) - gorilla.yaw) * turn;
      if (far > 1.2 && (angle < from || angle > to)) continue;
      crowd.blow[i] = blows;
      // Out of the way, and along with the arm.
      const nx = far > 0.1 ? dx / far : 0;
      const nz = far > 0.1 ? dz / far : 1;
      const power = (what === DO.fall ? 0.7 : 1) * (gorilla.rage > 0 ? 1.25 : 1) * (0.85 + roll() * 0.35);
      const force = 1 / (1 + SWIPE.tires * struck);
      struck += 1;
      const out = count(crowd.knock(i, SWIPE.harm * force * strength() * (gorilla.held >= 0 ? 1.25 : 1) * (0.85 + roll() * 0.3), (nx * 4.6 + nz * turn * 6.6) * power, (3.4 + roll() * 2.4) * power, (nz * 4.6 - nx * turn * 6.6) * power, 9));
      events.add(EVENT.hit, crowd.x[i]!, 1.1, crowd.z[i]!, out ? 1 : 0.6);
      many += 1;
    }
    if (many > 0) {
      told.freeze(Math.min(0.075, 0.028 + many * 0.01));
      if (gorilla.held >= 0) {
        // A man makes a fine club, for a while.
        if (count(crowd.squeeze(gorilla.held, 0.3))) told.freeze(0.03);
      }
    }
    if (part >= 1) shake(SWIPE.shakes, 0.3, 6.5);
  };

  /** Everybody around a place falls over, less so further out. */
  const blast = (x: number, z: number, reach: number, harm: number, power: number, up: number): number => {
    let many = 0;
    for (let i = 0; i < MEN; i += 1) {
      const what = crowd.doing[i]!;
      if (what === DO.held || what === DO.cling || what === DO.leap) continue;
      const dx = crowd.x[i]! - x;
      const dz = crowd.z[i]! - z;
      const far = Math.sqrt(dx * dx + dz * dz);
      if (far > reach) continue;
      const much = 1 - smoothstep(reach * 0.35, reach, far) * 0.62;
      const n = 1 / (far || 1);
      if (what === DO.out && crowd.tumble.count() > 22) continue;
      const out = count(crowd.knock(i, harm * much * (0.9 + roll() * 0.2), dx * n * power * much, up * much * (0.9 + roll() * 0.7), dz * n * power * much, 8));
      if (what !== DO.out) events.add(EVENT.hit, crowd.x[i]!, 0.9, crowd.z[i]!, out ? 1 : 0.5);
      many += 1;
    }
    return many;
  };

  const slam = () => {
    const x = gorilla.x + Math.sin(gorilla.yaw) * 1.25;
    const z = gorilla.z + Math.cos(gorilla.yaw) * 1.25;
    events.add(EVENT.slam, x, 0, z, gorilla.rage > 0 ? 1.3 : 1);
    jolt.vy -= 2.5;
    shake(1, 0.45, 8);
    const many = blast(x, z, SLAM.reach + (gorilla.rage > 0 ? 1 : 0), SLAM.harm * strength(), 7.2, 5.4);
    told.freeze(0.05 + Math.min(0.06, many * 0.006));
  };

  /** Runs men over. */
  const bump = (room: number, harm: number, power: number) => {
    for (let i = 0; i < MEN; i += 1) {
      const what = crowd.doing[i]!;
      if (crowd.blow[i] === blows || !crowd.stands(i) || what === DO.cling || what === DO.leap) continue;
      const gap = hullAt(crowd.x[i]!, crowd.z[i]!, gorilla, way);
      if (gap > room) continue;
      const fx = Math.sin(gorilla.yaw);
      const fz = Math.cos(gorilla.yaw);
      if ((crowd.x[i]! - gorilla.x) * fx + (crowd.z[i]! - gorilla.z) * fz < -0.3) continue;
      crowd.blow[i] = blows;
      const out = count(crowd.knock(i, harm * (0.9 + roll() * 0.2), (way.x * 0.75 + fx * 0.75) * power, power * (0.45 + roll() * 0.25), (way.z * 0.75 + fz * 0.75) * power, 10));
      events.add(EVENT.hit, crowd.x[i]!, 1, crowd.z[i]!, out ? 1 : 0.6);
      told.freeze(0.012);
    }
  };

  const grasp = () => {
    let best = -1;
    let score = GRAB.reach;
    const fx = Math.sin(gorilla.yaw);
    const fz = Math.cos(gorilla.yaw);
    for (let i = 0; i < MEN; i += 1) {
      const what = crowd.doing[i]!;
      if (what === DO.out || what === DO.cling || what === DO.leap || what === DO.held) continue;
      const dx = crowd.x[i]! - gorilla.x - fx * 1.5;
      const dz = crowd.z[i]! - gorilla.z - fz * 1.5;
      const far = Math.hypot(dx, dz) + (what === DO.fall || what === DO.lie ? 0.8 : 0);
      if (far < score) {
        score = far;
        best = i;
      }
    }
    if (best < 0) return;
    gorilla.held = best;
    fist();
    crowd.take(best, gripped);
    events.add(EVENT.grab, crowd.x[best]!, 1.3, crowd.z[best]!, 1);
    told.freeze(0.05);
  };
  const drop = () => {
    const man = gorilla.held;
    gorilla.held = -1;
    if (man >= 0) crowd.letGo(man, gorilla.vx, 1, gorilla.vz, 3);
  };
  const hurl = () => {
    const man = gorilla.held;
    gorilla.held = -1;
    if (man < 0) return;
    // From his hand to the chest of the man he is meant for, who walks on meanwhile, and not over the heads of everybody.
    const target = seek(aim, 18, 0.5, true);
    const soon = target.man < 0 ? 0 : target.far / THROW.speed;
    crowd.tumble.middle(man, spot);
    const wx = gorilla.x + Math.sin(target.yaw) * target.far + (crowd.vx[target.man] ?? 0) * soon - spot[0]!;
    const wz = gorilla.z + Math.cos(target.yaw) * target.far + (crowd.vz[target.man] ?? 0) * soon - spot[2]!;
    const far = Math.max(1, Math.hypot(wx, wz));
    const flight = clamp(far / THROW.speed, 0.15, 0.8);
    aim = Math.atan2(wx, wz);
    crowd.letGo(man, (wx / far) * THROW.speed, clamp((1 - spot[1]!) / flight + (GRAVITY / 2) * flight, -9, 5), (wz / far) * THROW.speed, 12);
    count(crowd.squeeze(man, THROW.harm * strength()));
    flying.push({ man, blow: (blows += 1) });
    events.add(EVENT.hurl, spot[0]!, spot[1]!, spot[2]!, 1);
  };
  /** Who flies through the air takes others with him. */
  const tumbling = () => {
    for (let n = flying.length - 1; n >= 0; n -= 1) {
      const { man, blow } = flying[n]!;
      const at = man * WEIGHTS * 3;
      const speed = crowd.tumble.speed(man);
      if (!crowd.tumble.awake[man] || speed < 5 || crowd.doing[man] === DO.held) {
        flying.splice(n, 1);
        continue;
      }
      const px = crowd.tumble.at[at + 21]!;
      const py = crowd.tumble.at[at + 22]!;
      const pz = crowd.tumble.at[at + 23]!;
      if (py > 2) continue;
      for (let i = 0; i < MEN; i += 1) {
        if (i === man || crowd.blow[i] === blow || !crowd.stands(i) || crowd.doing[i] === DO.cling) continue;
        const dx = crowd.x[i]! - px;
        const dz = crowd.z[i]! - pz;
        if (dx * dx + dz * dz > 1.8) continue;
        crowd.blow[i] = blow;
        const far = Math.hypot(dx, dz) || 1;
        const fx = Math.sin(aim);
        const fz = Math.cos(aim);
        const out = count(crowd.knock(i, THROW.others * strength() * (0.85 + roll() * 0.3), fx * speed * 0.5 + (dx / far) * 2.5, 3 + roll() * 2, fz * speed * 0.5 + (dz / far) * 2.5, 10));
        events.add(EVENT.hit, crowd.x[i]!, 1, crowd.z[i]!, out ? 1 : 0.7);
        crowd.tumble.push(man, -fx * speed * 0.07, 0.3, -fz * speed * 0.07);
        told.freeze(0.02);
      }
    }
  };

  // ---- How he runs

  const legs = (dt: number, wish: Wish, stick: number) => {
    const { act: doing, time: t } = gorilla;
    let wantX = wish.x;
    let wantZ = wish.z;
    let top = TOP * (gorilla.rage > 0 ? 1.18 : 1) * (1 - Math.min(0.4, crowd.clinging * 0.05)) * (gorilla.held >= 0 ? 0.9 : 1);
    let grip = 9;
    if (stick > 1) {
      wantX /= stick;
      wantZ /= stick;
    }
    const fx = Math.sin(gorilla.yaw);
    const fz = Math.cos(gorilla.yaw);
    if (doing === 'swipeL' || doing === 'swipeR') {
      const s = t > 0.07 && t < 0.27 ? (lunge / 0.2) * 1.15 : 0;
      wantX = wantX * top * 0.35 + fx * s;
      wantZ = wantZ * top * 0.35 + fz * s;
      top = 1;
      grip = s ? 30 : 12;
    } else if (doing === 'slam') {
      const s = t > SLAM.rise && t < SLAM.hit ? lunge / (SLAM.hit - SLAM.rise) : 0;
      wantX = fx * s;
      wantZ = fz * s;
      top = 1;
      grip = 40;
    } else if (doing === 'grab') {
      const s = t > 0.05 && t < GRAB.at ? lunge / (GRAB.at - 0.05) : 0;
      wantX = wantX * top * 0.3 + fx * s;
      wantZ = wantZ * top * 0.3 + fz * s;
      top = 1;
      grip = 30;
    } else if (doing === 'throw') top *= 0.25;
    else if (doing === 'charge') {
      const s = CHARGE.speed * smoothstep(0, 0.14, t) * (1 - 0.45 * smoothstep(CHARGE.seconds - 0.2, CHARGE.seconds, t)) * (gorilla.rage > 0 ? 1.12 : 1);
      wantX = Math.sin(aim) * s;
      wantZ = Math.cos(aim) * s;
      top = 1;
      grip = 22;
    } else if (doing !== 'none') top = 0;
    const ease = follow(grip, dt);
    gorilla.vx += (wantX * top - gorilla.vx) * ease;
    gorilla.vz += (wantZ * top - gorilla.vz) * ease;
    gorilla.x += gorilla.vx * dt;
    gorilla.z += gorilla.vz * dt;
    const far = Math.hypot(gorilla.x, gorilla.z);
    const limit = CLEARING - 1.2;
    if (far > limit) {
      gorilla.x *= limit / far;
      gorilla.z *= limit / far;
    }
    gorilla.speed = Math.hypot(gorilla.vx, gorilla.vz);
    if (doing === 'none' && stick > 0.12) {
      const was = gorilla.yaw;
      gorilla.yaw = turnTo(gorilla.yaw, Math.atan2(wish.x, wish.z), dt * 8.5);
      turnSpeed = mix(turnSpeed, wrap(gorilla.yaw - was) / dt, follow(10, dt));
    } else turnSpeed *= 1 - follow(8, dt);
    lean = mix(lean, clamp(turnSpeed * 0.055 * Math.min(1, gorilla.speed / 5), -0.3, 0.3), follow(8, dt));
    // At full speed he runs over who stands in his way.
    if (doing === 'none' && gorilla.speed > 4.6) {
      bump(0.22, 0.14 * strength(), 4.6);
      if (Math.floor(time * 2) !== Math.floor((time - dt) * 2)) blows += 1;
    }
    const gallops = doing === 'charge' ? 1 : doing === 'none' ? smoothstep(1.6, 3.2, gorilla.speed) : 0;
    running += (gallops - running) * follow(13, dt);
    const old = phase;
    phase += strides(gorilla.speed) * dt;
    if (running > 0.5) {
      for (const [when, k] of [
        [0, 0],
        [0.5, 2],
      ] as const)
        if (Math.floor(phase - when) !== Math.floor(old - when)) {
          const limb = limbs[k]!;
          events.add(EVENT.step, gorilla.x + Math.sin(gorilla.yaw) * (limb.hand ? 0.8 : -0.2), 0, gorilla.z + Math.cos(gorilla.yaw) * (limb.hand ? 0.8 : -0.2), 0.5 + gorilla.speed * 0.06);
        }
    }
    for (const limb of limbs) if (limb.t < 1) limb.t = Math.min(1, limb.t + dt / 0.17);
    bodies(dt);
    const calm = follow(6, dt);
    gorilla.swing.x = mix(gorilla.swing.x, clamp(-gorilla.vx * 0.09 - jolt.vx * 0.2, -1, 1), calm);
    gorilla.swing.y = mix(gorilla.swing.y, clamp(-jolt.vy * 0.3, -1, 1), calm);
    gorilla.swing.z = mix(gorilla.swing.z, clamp(-gorilla.vz * 0.09 - jolt.vz * 0.2, -1, 1), calm);
  };

  /** Balls in the shape of his body, for men who fall on him. And those who lie in his way roll aside. */
  const bodies = (dt: number) => {
    const { joints } = ape;
    const { hulls } = gorilla;
    const ball = (k: number, joint: number, size: number) => {
      for (let n = 0; n < 3; n += 1) hulls[k * 4 + n] = joints[joint * 3 + n]!;
      hulls[k * 4 + 3] = size;
    };
    ball(0, BONE.hips, 0.42);
    ball(1, BONE.chest, 0.5);
    ball(2, BONE.head, 0.28);
    ball(3, BONE.arms[0] + 1, 0.2);
    ball(4, BONE.arms[1] + 1, 0.2);
    nudge -= dt;
    if (nudge > 0 || gorilla.speed < 1.5 || crowd.tumble.count() > 20) return;
    for (let i = 0; i < MEN; i += 1) {
      const what = crowd.doing[i];
      if ((what !== DO.out && what !== DO.lie) || crowd.tumble.awake[i]) continue;
      if (hullAt(crowd.x[i]!, crowd.z[i]!, gorilla, way) > 0.1) continue;
      const power = Math.min(3.2, gorilla.speed * 0.45);
      crowd.knock(i, 0, way.x * power + gorilla.vx * 0.25, 1.1, way.z * power + gorilla.vz * 0.25, 2);
      nudge = 0.07;
      return;
    }
  };

  // ---- How it looks

  const pictured = () => {
    const { act: doing, time: t, yaw } = gorilla;
    // Waiting, walking, running.
    pose.set(ALERT);
    breathe(pose, time, clamp(1.15 - gorilla.health) * 0.9);
    if (running > 0.01) {
      gallop(run, phase, doing === 'charge' ? Math.max(gorilla.speed, 9) : gorilla.speed, doing === 'charge' ? 1 : 0);
      mixPose(pose, pose, run, running);
    }
    if (carrying > 0.01) {
      // The right arm holds somebody up. The body makes room for that.
      const hand = POSE.hands[1];
      for (let k = 0; k < HAND.size; k += 1) pose[hand + k] = mix(pose[hand + k]!, CARRY[hand + k]!, carrying);
      pose[POSE.lean] = pose[POSE.lean]! - 0.24 * carrying;
      pose[POSE.chest + 1] = pose[POSE.chest + 1]! - 0.12 * carrying;
      pose[POSE.shrug + 1] = CARRY[POSE.shrug + 1]! * carrying;
    }
    if (doing !== 'none' && doing !== 'charge') {
      const own = MOTIONS[doing];
      sample(acting, own, doing === 'buried' ? t % own.seconds : Math.min(t, own.seconds));
      const strong = doing === 'fall' || doing === 'triumph' || doing === 'buried' ? 1 : 1 - smoothstep(own.seconds - 0.1, own.seconds, t);
      mixPose(pose, pose, acting, strong);
      if (gorilla.held >= 0 && doing !== 'throw' && doing !== 'grab') pose[POSE.hands[1] + HAND.fist] = 0.5;
    }
    if (fade < 1) mixPose(pose, before, pose, fade * fade * (3 - 2 * fade));
    // Into the curve, and the jolts.
    pose[POSE.lean + 2] = pose[POSE.lean + 2]! - lean;
    pose[POSE.chest + 1] = pose[POSE.chest + 1]! + lean * 0.5;
    pose[POSE.head + 1] = pose[POSE.head + 1]! + lean * 0.9;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const jx = jolt.x * cos - jolt.z * sin;
    const jz = jolt.z * cos + jolt.x * sin;
    pose[POSE.hips] = pose[POSE.hips]! + jx * 0.4;
    pose[POSE.hips + 1] = pose[POSE.hips + 1]! + jolt.y * 0.7;
    pose[POSE.hips + 2] = pose[POSE.hips + 2]! + jz * 0.4;
    pose[POSE.lean] = pose[POSE.lean]! + jz * 0.9;
    pose[POSE.lean + 2] = pose[POSE.lean + 2]! - jx * 1.1;
    pose[POSE.head] = pose[POSE.head]! - jz * 1.2;
    pose[POSE.head + 1] = pose[POSE.head + 1]! + jx * 1.4;
    if (sinceHurt < 0.3 && gorilla.health > 0) pose[POSE.jaw] = Math.max(pose[POSE.jaw]!, 0.35 * (1 - sinceHurt / 0.3));
    if (doing === 'roar' || doing === 'triumph' || doing === 'burst') pose[POSE.jaw] = pose[POSE.jaw]! * (0.93 + 0.07 * Math.sin(time * 52));
    if (gorilla.rage > 0) pose[POSE.jaw] = Math.max(pose[POSE.jaw]!, 0.3 + 0.1 * Math.sin(time * 9));
    gorilla.jaw = pose[POSE.jaw]!;
    plant(sin, cos);
    ape.solve(pose, gorilla.x, gorilla.y, gorilla.z, yaw);
    if (gorilla.held >= 0) fist();
  };

  const plant = (sin: number, cos: number) => {
    const free = running > 0.5 || gorilla.y > 0.05;
    limbs.forEach((limb, k) => {
      const px = pose[limb.pose]!;
      const py = pose[limb.pose + 1]!;
      const pz = pose[limb.pose + 2]!;
      if (free || py > (limb.hand ? 0.58 : 0.2)) {
        limb.on = false;
        return;
      }
      const wx = gorilla.x + px * cos + pz * sin;
      const wz = gorilla.z + pz * cos - px * sin;
      if (!limb.on) {
        limb.on = true;
        limb.fromX = ape.joints[limb.joint * 3]!;
        limb.fromZ = ape.joints[limb.joint * 3 + 2]!;
        limb.x = wx;
        limb.z = wz;
        const far = Math.hypot(wx - limb.fromX, wz - limb.fromZ);
        limb.t = far > 0.05 && far < 2 ? 0 : 1;
      }
      const far = Math.hypot(wx - limb.x, wz - limb.z);
      const other = limbs[k ^ 1]!;
      if (limb.t >= 1 && far > (limb.hand ? 0.34 : 0.27) && (other.t >= 1 || far > 0.75)) {
        limb.t = 0;
        limb.fromX = limb.x;
        limb.fromZ = limb.z;
        events.add(EVENT.step, wx, 0, wz, 0.25);
      }
      let x = limb.x;
      let z = limb.z;
      if (limb.t < 1) {
        // He steps to where he will be in a moment.
        limb.x = wx + gorilla.vx * 0.1;
        limb.z = wz + gorilla.vz * 0.1;
        const s = limb.t * limb.t * (3 - 2 * limb.t);
        x = mix(limb.fromX, limb.x, s);
        z = mix(limb.fromZ, limb.z, s);
        pose[limb.pose + 1] = py + Math.sin(limb.t * Math.PI) * (limb.hand ? 0.16 : 0.13);
        if (!limb.hand) pose[limb.pose + FOOT.tip] = pose[limb.pose + FOOT.tip]! + Math.sin(limb.t * Math.PI) * 0.35;
      }
      const dx = x - gorilla.x;
      const dz = z - gorilla.z;
      pose[limb.pose] = dx * cos - dz * sin;
      pose[limb.pose + 2] = dz * cos + dx * sin;
    });
  };

  /** Where the trunk of a man is who is in his right hand: the fingers go round the chest. */
  const fist = () => {
    for (const [k, up, side] of GRIPPED) {
      ape.place(spot, 0, BONE.arms[1] + 2, middle[0] + thumb[0] * up + fingers[0] * side, middle[1] + thumb[1] * up + fingers[1] * side, middle[2] + thumb[2] * up + fingers[2] * side);
      gripped.set(spot, k * 3);
    }
  };
  return gorilla;
}
