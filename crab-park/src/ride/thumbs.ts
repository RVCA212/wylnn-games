/**
 * Two thumbs on the glass, as the two sticks of a controller, and the buttons over them. No drawing here, so that
 * tests can use it. Ported from Crab Park for the browser. Glass is not a stick that one can feel, so three things
 * are different:
 * - The middle is where the finger lands, and it comes along when the finger goes over the rim. A change to the
 *   other side works at once that way.
 * - A flick ends with the finger leaving the glass. The stick stays where it is until the throw is done, or the
 *   throw would lose half of its power.
 * - A thumb moves in an arc and never quite level. Close to level and upright it is straightened, so that a spin does
 *   not become a cork by accident.
 */
import type { Controls } from '../core/controller';

/** Seconds: the speed of the finger is measured over this time. */
const MEMORY = 0.04;
/** Radii a second: faster is a flick, slower is a finger that is lifted. */
const FLICK = 5;
/** Many stop for a moment before they lift the finger. For this long it still counts as a flick. */
const LATELY = 0.2;
/** A flick is still on its way when the finger lets go: this much of its speed is added. */
const BEYOND = 0.012;
/** The stick stays this long after a flick on flat snow, and never longer than the second number. */
const HOLD = 0.35;
const LONGEST = 1.2;
/** It takes this long to go back to the middle. */
const BACK = 0.08;

const clamp = (x: number, from: number, to: number): number => Math.min(to, Math.max(from, x));

/** Straightens a direction close to level and upright: 17 degrees off count as straight, and 45 degrees are still 45. */
export function straighten(x: number, y: number, slack = 17): [number, number] {
  const far = Math.hypot(x, y);
  if (far < 1e-6) return [0, 0];
  const eighth = Math.PI / 4;
  const give = (slack * Math.PI) / 180;
  const angle = Math.atan2(y, x);
  const nearest = Math.round(angle / (2 * eighth)) * 2 * eighth;
  const off = angle - nearest;
  const better = nearest + (Math.sign(off) * Math.max(0, Math.abs(off) - give) * eighth) / (eighth - give);
  return [Math.cos(better) * far, Math.sin(better) * far];
}

/** Nothing close to the middle, and a soft start: a small push is a small turn, and a full one is still full. */
export function stick(x: number, y: number, softness = 1, dead = 0.1): [number, number] {
  const far = Math.hypot(x, y);
  if (far < dead) return [0, 0];
  const strength = Math.min(1, (far - dead) / (0.95 - dead)) ** softness / far;
  return [x * strength, y * strength];
}
const upright = (v: number): number => Math.sign(v) * clamp((Math.abs(v) - 0.1) / 0.8, 0, 1);
/** Both thumbs apart, one up and one down: 1 stretches the body, -1 tucks it. The one that is less far out says how much. */
const foldOf = (left: number, right: number): number => (left * right < 0 ? Math.sign(left) * Math.min(Math.abs(left), Math.abs(right)) : 0);

export class Thumb {
  /** Points from the middle to the rim. */
  radius = 54;
  on = false;
  /** Where the stick is, -1 to 1, y down, and where its middle is on the screen. */
  x = 0;
  y = 0;
  middleX = 0;
  middleY = 0;
  private hold = 0;
  private since = 9;
  private path: [number, number, number][] = [];
  private fast = -9;

  constructor(private readonly flicks = false) {}

  /** Nobody uses it, and it is back in the middle. */
  get free(): boolean {
    return !this.on && this.since >= 9;
  }
  down(x: number, y: number, t: number): void {
    Object.assign(this, { on: true, x: 0, y: 0, middleX: x, middleY: y, hold: 0, since: 9, path: [[t, x, y]], fast: -9 });
  }
  move(x: number, y: number, t: number): void {
    if (!this.on) return;
    this.set(x, y);
    this.path.push([t, x, y]);
    while (this.path.length > 2 && t - this.path[0]![0] > MEMORY) this.path.shift();
    this.speed(t);
  }
  /** The finger lets go. True when that was a flick. */
  up(t: number): boolean {
    if (!this.on) return false;
    this.on = false;
    const [vx, vy] = this.speed(t);
    const last = this.path.at(-1)!;
    if (!this.flicks || t - this.fast > LATELY) {
      this.drop();
      return false;
    }
    this.set(last[1] + vx * BEYOND, last[2] + vy * BEYOND);
    this.hold = HOLD;
    this.since = 0;
    return true;
  }
  drop(): void {
    Object.assign(this, { on: false, x: 0, y: 0, hold: 0, since: 9 });
  }
  /** `wait`: the stick has to stay a little longer, see `leaving`. */
  tick(dt: number, wait = false): void {
    if (this.on || this.since >= 9) return;
    this.since += dt;
    this.hold -= dt;
    if (this.hold > 0 || (wait && this.since < LONGEST)) return;
    const less = Math.exp(-dt / (BACK / 3));
    this.x *= less;
    this.y *= less;
    if (Math.hypot(this.x, this.y) < 0.02) this.drop();
  }
  private speed(t: number): [number, number] {
    const lately = this.path.filter(([when]) => t - when <= MEMORY);
    const last = lately.at(-1);
    let first = lately[0];
    // When the phone stutters, a whole flick comes as one move. Until then the finger lay still, or there would have been more.
    if (last && lately.length === 1 && this.path.length > 1) {
      const before = this.path.at(-2)!;
      first = [last[0] - MEMORY, before[1], before[2]];
    }
    const dt = first && last ? last[0] - first[0] : 0;
    const v: [number, number] = dt > 0.004 ? [(last![1] - first![1]) / dt, (last![2] - first![2]) / dt] : [0, 0];
    if (Math.hypot(v[0], v[1]) >= FLICK * this.radius) this.fast = t;
    return v;
  }
  private set(x: number, y: number): void {
    let dx = x - this.middleX;
    let dy = y - this.middleY;
    const far = Math.hypot(dx, dy);
    if (far > this.radius) {
      const over = (far - this.radius) / far;
      this.middleX += dx * over;
      this.middleY += dy * over;
      dx -= dx * over;
      dy -= dy * over;
    }
    this.x = dx / this.radius;
    this.y = dy / this.radius;
  }
}

/** On the way up to a lip, or just over it? If the stick were let go before, that would count as a throw the other way. */
export const leaving = (rider: { grounded: boolean; lip: { t: number } | null; airT: number }): boolean => (rider.grounded ? !!rider.lip && rider.lip.t < LONGEST : rider.airT < 0.15);

export type Key = 'pop' | 'brake' | 'handL' | 'handR';
export type Tap = Key | 'menu' | 'again';
export const KEYS: readonly Key[] = ['pop', 'brake', 'handL', 'handR'];

/** A round button: its middle and its radius, in points. */
export interface Spot {
  x: number;
  y: number;
  r: number;
}

export interface Finger {
  id: number;
  x: number;
  y: number;
  /** Seconds. */
  t: number;
}

interface Held extends Finger {
  key: Tap | null;
  stick: Thumb | null;
  fromX: number;
  fromY: number;
  fromT: number;
  /** It came down while the skier was lying in the snow. */
  afterFall: boolean;
}

/** The whole glass: which finger does what. */
export class Pads {
  readonly left = new Thumb();
  readonly right = new Thumb(true);
  readonly pressed: Record<Key, boolean> = { pop: false, brake: false, handL: false, handR: false };
  readonly spots: Record<Tap, Spot> = { pop: { x: 0, y: 0, r: 0 }, brake: { x: 0, y: 0, r: 0 }, handL: { x: 0, y: 0, r: 0 }, handR: { x: 0, y: 0, r: 0 }, menu: { x: 0, y: 0, r: 0 }, again: { x: 0, y: 0, r: 0 } };
  /** Where the sticks are when nobody touches them. */
  readonly rest = { left: { x: 0, y: 0 }, right: { x: 0, y: 0 } };
  /** Menu and again, once the finger has let go of them. */
  readonly taps: ('menu' | 'again')[] = [];
  private readonly held = new Map<number, Held>();
  private width = 0;

  /** The sizes are those of the browser game: they go with the shorter side of the screen. */
  place(width: number, height: number, insets: { top: number; right: number; bottom: number; left: number }): void {
    const short = Math.min(width, height);
    const r = clamp(short * 0.138, 36, 66);
    const key = clamp(short * 0.18, 48, 92) / 2;
    const away = r * 1.62;
    this.width = width;
    this.left.radius = this.right.radius = r;
    const low = height - insets.bottom - away;
    Object.assign(this.rest.left, { x: insets.left + away + 8, y: low });
    Object.assign(this.rest.right, { x: width - insets.right - away - 8, y: low });
    const y = height - insets.bottom - r * 3.24 - 12 - key;
    const start = insets.left + 16 + key;
    const end = width - insets.right - 16 - key;
    const next = key * 2 + 12;
    Object.assign(this.spots.pop, { x: start, y, r: key });
    Object.assign(this.spots.brake, { x: start + next, y, r: key });
    Object.assign(this.spots.handL, { x: end - next, y, r: key });
    Object.assign(this.spots.handR, { x: end, y, r: key });
    Object.assign(this.spots.menu, { x: insets.left + 14 + 22, y: insets.top + 10 + 22, r: 22 });
    // The corner itself belongs to the button of the app.
    Object.assign(this.spots.again, { x: width - insets.right - 14 - 22 - 64, y: insets.top + 10 + 22, r: 22 });
    this.drop();
  }

  /** `fingers` are all that touch the glass now. `gone` are those that have just let go, with the place where they did. */
  touch(fingers: readonly Finger[], gone: readonly Finger[], fallen: boolean): void {
    for (const finger of gone) this.lift(finger, fallen);
    // One that is missing without a word was taken away by the phone.
    for (const [id, held] of this.held) {
      if (fingers.some((finger) => finger.id === id)) continue;
      this.held.delete(id);
      held.stick?.drop();
      if (held.key && held.key in this.pressed) this.pressed[held.key as Key] = false;
    }
    for (const finger of fingers) {
      const held = this.held.get(finger.id);
      if (!held) {
        if (!gone.some(({ id }) => id === finger.id)) this.land(finger, fallen);
      } else if (finger.x !== held.x || finger.y !== held.y) {
        held.stick?.move(finger.x, finger.y, finger.t);
        Object.assign(held, finger);
      }
    }
  }
  private keyAt(x: number, y: number): Tap | null {
    let best: Tap | null = null;
    let least = 1.18;
    for (const name of Object.keys(this.spots) as Tap[]) {
      const { x: sx, y: sy, r } = this.spots[name];
      const far = Math.hypot(x - sx, y - sy) / r;
      if (far < least) [best, least] = [name, far];
    }
    return best;
  }
  private land(finger: Finger, fallen: boolean): void {
    const key = this.keyAt(finger.x, finger.y);
    let thumb: Thumb | null = null;
    if (key && key in this.pressed) this.pressed[key as Key] = true;
    if (!key) {
      thumb = finger.x < this.width / 2 ? this.left : this.right;
      // There is a finger on this stick already.
      if (thumb.on) thumb = null;
      thumb?.down(finger.x, finger.y, finger.t);
    }
    this.held.set(finger.id, { ...finger, key, stick: thumb, fromX: finger.x, fromY: finger.y, fromT: finger.t, afterFall: fallen });
  }
  private lift(finger: Finger, fallen: boolean): void {
    const held = this.held.get(finger.id);
    if (!held) return;
    this.held.delete(finger.id);
    if (held.key && held.key in this.pressed) this.pressed[held.key as Key] = false;
    else if (held.key) {
      if (this.keyAt(finger.x, finger.y) === held.key) this.taps.push(held.key as 'menu' | 'again');
    } else if (held.stick) {
      held.stick.move(finger.x, finger.y, finger.t);
      held.stick.up(finger.t);
      // After a fall a short tap anywhere is enough.
      if (fallen && held.afterFall && finger.t - held.fromT < 0.6 && Math.hypot(finger.x - held.fromX, finger.y - held.fromY) < 14) this.taps.push('again');
    }
  }
  drop(): void {
    this.held.clear();
    this.left.drop();
    this.right.drop();
    for (const key of KEYS) this.pressed[key] = false;
  }

  /** What the thumbs say in this picture. `inverted`: up and down of the upper body are the other way round. */
  read(out: Controls, dt: number, wait: boolean, inverted: boolean): Controls {
    this.right.tick(dt, wait);
    const [ax, ay] = straighten(this.left.x, this.left.y);
    const [bx, by] = straighten(this.right.x, this.right.y);
    const [lx, ly] = stick(ax, ay, 1.3);
    const [rx, ry] = stick(bx, by);
    out.lean = lx;
    out.fore = 0 - ly;
    out.tx = rx;
    out.ty = inverted ? ry : 0 - ry;
    out.fold = foldOf(upright(-ay), upright(-by));
    out.crouch = this.pressed.pop ? 1 : 0;
    out.handL = this.pressed.handL ? 1 : 0;
    out.handR = this.pressed.handR ? 1 : 0;
    out.brake = this.pressed.brake ? 1 : 0;
    return out;
  }
}
