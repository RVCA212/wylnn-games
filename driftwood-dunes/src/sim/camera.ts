/**
 * Where the camera is, for every moment of a round.
 *
 * It flies over a hole before it is played, stands behind the golfer while the player aims, looks down from
 * above when asked to, and follows the ball: a short shot from behind, a long one first from behind and then
 * from beside the place where it will come down. That place is known the moment the ball is struck.
 *
 * Nothing here knows about the screen: a view is seven numbers, and tests can ask for them.
 */
import type { Land } from '../course/land';
import { project, spotOn } from '../course/shapes';
import { distance, headingTo, type Spot } from './aim';
import { INTRO_TIME, type Play } from './play';

/** Where the camera is, what it looks at, and how wide it sees from top to bottom, in radians. */
export interface View {
  x: number;
  y: number;
  z: number;
  toX: number;
  toY: number;
  toZ: number;
  fov: number;
}

/** The player's choice while aiming: from behind the ball, or from above the hole. */
export type Angle = 'behind' | 'above';

type Shot = 'intro' | 'behind' | 'above' | 'follow' | 'landing' | 'green' | 'course';

export interface Director {
  view: View;
  /** How dark the picture is after a cut, from 1 to 0. */
  curtain: number;
  shot: Shot | null;
  /** A soft change from one shot to the next: where it began, and how far it is, up to 1. */
  from: View;
  blend: number;
  /** Where the camera beside the landing place stands, and for which stroke of the round that was worked out. */
  stand: { x: number; y: number; z: number; use: boolean };
  standFor: number;
  /** How far the camera has gone along behind a rolling ball. */
  along: number;
  /** The view from above. It is worked out when the player asks for it, and then stands still under the finger. */
  above: View;
}

/** The shares of the picture's height that panels cover at the top and at the bottom. */
export interface Band {
  top: number;
  bottom: number;
}

const NO_BAND: Band = { top: 0, bottom: 0 };

const newView = (): View => ({ x: 0, y: 10, z: 0, toX: 0, toY: 0, toZ: -10, fov: 0.9 });

export function newDirector(): Director {
  return { view: newView(), curtain: 0, shot: null, from: newView(), blend: 1, stand: { x: 0, y: 0, z: 0, use: false }, standFor: -1, along: 0, above: newView() };
}

const smooth = (t: number): number => t * t * (3 - 2 * t);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

/** The camera never goes into the ground or the water. */
function floorOf(land: Land, x: number, z: number): number {
  return Math.max(land.heightAt(x, z), land.waterAt(x, z));
}

// ---- The flight over the hole.

const along = { x: 0, z: 0, dx: 0, dz: 0 };

function introView(play: Play, out: View): void {
  const { hole, land } = play;
  const share = smooth(clamp(play.time / INTRO_TIME, 0, 1));
  // From behind the tee to a little short of the green.
  const from = -26;
  const to = Math.max(hole.length - 42, hole.length * 0.6);
  const at = mix(from, to, share);
  spotOn(hole, clamp(at, 0, hole.length), along);
  const x = along.x + along.dx * Math.min(at, 0);
  const z = along.z + along.dz * Math.min(at, 0);
  const high = 9 + 24 * Math.sin(Math.PI * Math.min(share * 1.15, 1)) * Math.min(1, hole.length / 300) + 5 * share;
  out.x = x;
  out.z = z;
  out.y = floorOf(land, x, z) + high;
  // It looks ahead along the hole, and at the end at the flag.
  const ahead = clamp(at + mix(110, 60, share), 0, hole.length);
  spotOn(hole, ahead, along);
  const pinShare = smooth(clamp((share - 0.55) / 0.45, 0, 1));
  out.toX = mix(along.x, play.pin.x, pinShare);
  out.toZ = mix(along.z, play.pin.z, pinShare);
  out.toY = land.heightAt(out.toX, out.toZ) + 1;
  out.fov = 0.9;
}

// ---- Behind the ball.

/** How far behind the ball the camera stands, for a shot and for a putt. */
const BACK = 7.6;
const PUTT_BACK = 5.4;
/**
 * Where on the picture the ball sits, from 0 at the top to 1, when no panel is in the way; how much lower
 * it may go for the sake of the mark; and how high the mark may be.
 */
const BALL_AT = 0.67;
const BALL_SLACK = 0.11;
const MARK_HIGHEST = 0.25;

/** The ball is shown just above the panels at the bottom of the picture. */
function ballPlace(band: Band): number {
  return clamp(1 - band.bottom - 0.035, 0.45, BALL_AT);
}

/**
 * The view from behind a ball toward a mark. `gone` is how far the camera has moved on along the line,
 * behind a ball that rolls away, and `ballAt` is where on the picture the ball belongs.
 */
function behindView(land: Land, from: Spot, mark: Spot, putt: boolean, gone: number, ballAt: number, out: View): void {
  const heading = headingTo(from, mark);
  const dx = Math.sin(heading);
  const dz = -Math.cos(heading);
  // For a putt the camera is nearer, and high enough to see the green beyond the golfer: from low down
  // the golfer would hide a hole that is left of the line.
  const back = putt ? PUTT_BACK : BACK;
  const up = putt ? 3.4 : 2.9;
  const fov = putt ? 0.72 : 0.98;
  const footY = land.heightAt(from.x, from.z);
  const x = from.x + dx * (gone - back);
  const z = from.z + dz * (gone - back);
  const y = Math.max(footY + up, floorOf(land, x, z) + 1.3);
  const half = Math.tan(fov / 2);
  const ballDown = Math.atan2(y - footY, back);
  const far = Math.hypot(mark.x - x, mark.z - z);
  const markDown = Math.atan2(y - land.heightAt(mark.x, mark.z), Math.max(far, 1));
  // The ball low in the picture, the mark not out at the top, and the ball not out at the bottom.
  let pitch = ballDown - Math.atan(2 * (ballAt - 0.5) * half);
  pitch = Math.min(pitch, markDown - Math.atan(2 * (MARK_HIGHEST - 0.5) * half));
  pitch = Math.max(pitch, ballDown - Math.atan(2 * (ballAt + BALL_SLACK - 0.5) * half));
  out.x = x;
  out.y = y;
  out.z = z;
  out.toX = x + dx * Math.cos(pitch) * 60;
  out.toY = y - Math.sin(pitch) * 60;
  out.toZ = z + dz * Math.cos(pitch) * 60;
  out.fov = fov;
}

// ---- From above.

/**
 * The view down on the rest of the hole: the ball at the bottom, the flag at the top, both clear of the
 * panels. `aspect` is the width of the picture over its height.
 */
export function aboveView(play: Play, aspect: number, out: View, band: Band = NO_BAND): View {
  const { land, hole, pin } = play;
  const from = play.round.ball;
  const far = Math.max(distance(from, pin), 1);
  const ux = (pin.x - from.x) / far;
  const uz = (pin.z - from.z) / far;
  // What has to be in the picture, along the way to the flag and to both sides of it. Near the hole it is
  // less: a putt is read from close by.
  const room = Math.min(1, 0.2 + far / 55);
  let low = -Math.max(14 * room, far * 0.09);
  let high = far + Math.max(16 * room, far * 0.1);
  let wide = 22 * room;
  const take = (x: number, z: number, room: number): void => {
    const a = (x - from.x) * ux + (z - from.z) * uz;
    const b = Math.abs(-(x - from.x) * uz + (z - from.z) * ux);
    low = Math.min(low, a - room);
    high = Math.max(high, a + room);
    wide = Math.max(wide, b + room);
  };
  take(play.target.x, play.target.z, 14 * room);
  // The way the hole bends, from where the ball is.
  for (let at = project(hole, from.x, from.z).along; at <= hole.length; at += 25) {
    spotOn(hole, at, along);
    take(along.x, along.z, 18 * room);
  }
  const fov = 0.8;
  const half = Math.tan(fov / 2);
  // The part of the picture that no panel covers, and how far its middle is above the middle of the picture.
  const free = clamp(1 - band.top - band.bottom, 0.3, 1);
  const lift = (band.bottom - band.top) / 2;
  const span = Math.max((high - low) / free, (wide * 2) / aspect, 14);
  const middle = (low + high) / 2 - lift * span;
  const cx = from.x + ux * middle;
  const cz = from.z + uz * middle;
  const ground = land.heightAt(clamp(cx, land.frame.x0, land.frame.x0 + land.frame.width), clamp(cz, land.frame.z0, land.frame.z0 + land.frame.depth));
  const height = span / 2 / half;
  // A little behind the middle, so that up on the picture is the way to the flag.
  out.x = cx - ux * height * 0.02;
  out.z = cz - uz * height * 0.02;
  out.y = ground + height;
  out.toX = cx;
  out.toY = ground;
  out.toZ = cz;
  out.fov = fov;
  return out;
}

// ---- With the ball.

/** A shot that flies longer and farther than this gets the camera beside its landing place. */
const LONG_AIR = 2.5;
const LONG_WAY = 70;

/** Finds a place to stand beside where the ball will stop, from which it can be seen coming. */
function findStand(play: Play, stand: Director['stand']): void {
  const { land, forecast, shotFrom } = play;
  const rest = forecast.rest;
  const far = distance(shotFrom, rest);
  stand.use = forecast.airTime > LONG_AIR && far > LONG_WAY;
  if (!stand.use) return;
  const dx = (rest.x - shotFrom.x) / far;
  const dz = (rest.z - shotFrom.z) / far;
  const restY = floorOf(land, rest.x, rest.z);
  let found = false;
  // Nearly in line with the shot: a phone held upright does not see far to the sides.
  for (const [ahead, side] of [[15, 2.6], [15, -2.6], [21, 0], [11, 3.5], [11, -3.5], [26, 4], [26, -4], [-13, 3], [-13, -3]] as const) {
    const x = rest.x + dx * ahead - dz * side;
    const z = rest.z + dz * ahead + dx * side;
    const frame = land.frame;
    if (x < frame.x0 + 4 || z < frame.z0 + 4 || x > frame.x0 + frame.width - 4 || z > frame.z0 + frame.depth - 4) continue;
    if (land.surfaceAt(x, z) === 'water') continue;
    let clear = true;
    for (const tree of land.treesNear(x, z)) if (Math.hypot(tree.x - x, tree.z - z) < tree.radius + 1.5) clear = false;
    const y = floorOf(land, x, z) + 2.3;
    // The ground between the camera and the ball must not be in the way.
    for (let k = 1; k < 8 && clear; k += 1) {
      const t = k / 8;
      if (mix(y, restY + 0.4, t) < land.heightAt(mix(x, rest.x, t), mix(z, rest.z, t)) + 0.15) clear = false;
    }
    if (!clear) continue;
    stand.x = x;
    stand.y = y;
    stand.z = z;
    found = true;
    break;
  }
  if (!found) {
    stand.x = rest.x + dx * 15 - dz * 2.6;
    stand.z = rest.z + dz * 15 + dx * 2.6;
    stand.y = Math.max(floorOf(land, stand.x, stand.z), restY) + 6;
  }
}

/** The moment at which the picture changes to the camera beside the landing place. */
function cutTime(play: Play): number {
  return clamp(play.forecast.airTime * 0.42, 1, 2.4);
}

function flightView(director: Director, play: Play, aspect: number, ballAt: number, out: View): Shot {
  const { land, ball } = play;
  const putt = play.club === 'P';
  if (director.standFor !== play.round.shots && play.phase === 'flight') {
    director.standFor = play.round.shots;
    director.along = 0;
    findStand(play, director.stand);
  }
  const stand = director.stand;
  if (stand.use && (play.phase === 'result' || ball.time >= cutTime(play))) {
    // It looks between the ball and the place where the ball will stop, wide enough for both:
    // the ball is seen coming down onto the ground, not alone in the sky.
    const rest = play.forecast.rest;
    let bx = ball.x - stand.x;
    let by = ball.y + 0.1 - stand.y;
    let bz = ball.z - stand.z;
    const far = Math.hypot(bx, by, bz) || 1;
    bx /= far;
    by /= far;
    bz /= far;
    let rx = rest.x - stand.x;
    let ry = floorOf(land, rest.x, rest.z) - stand.y;
    let rz = rest.z - stand.z;
    const restFar = Math.hypot(rx, ry, rz) || 1;
    rx /= restFar;
    ry /= restFar;
    rz /= restFar;
    const apart = Math.acos(clamp(bx * rx + by * ry + bz * rz, -1, 1));
    // How far apart the two are to the side and in height, as the camera turns.
    let aside = Math.abs(Math.atan2(bx, -bz) - Math.atan2(rx, -rz));
    if (aside > Math.PI) aside = 2 * Math.PI - aside;
    const above = Math.abs(Math.asin(clamp(by, -1, 1)) - Math.asin(clamp(ry, -1, 1)));
    // The nearer the ball is to the ground, the more the camera looks at the ball alone.
    const share = clamp(apart / 0.5, 0, 0.5);
    out.x = stand.x;
    out.y = stand.y;
    out.z = stand.z;
    out.toX = stand.x + mix(bx, rx, share) * 50;
    out.toY = stand.y + mix(by, ry, share) * 50;
    out.toZ = stand.z + mix(bz, rz, share) * 50;
    // As near as a television picture: a few metres of ground around the ball.
    const forBoth = Math.max(above * 1.5, 2 * Math.atan(Math.tan(Math.min(aside * 0.75, 1.2)) / aspect));
    out.fov = clamp(Math.max(2 * Math.atan(7.5 / far), share >= 0.5 ? forBoth : forBoth * share * 2), 0.16, 1.15);
    return 'landing';
  }
  // From behind. The camera goes along with a ball that rolls or flies away, but not all the way.
  const from = play.shotFrom;
  const heading = headingTo(from, play.target);
  const gone = (ball.x - from.x) * Math.sin(heading) - (ball.z - from.z) * Math.cos(heading);
  const leash = stand.use ? Infinity : putt ? 3.2 : 9;
  // The camera does not stop beside the golfer, who would fill the side of the picture: it waits behind
  // the golfer until the ball is far enough away, and then goes past in one move.
  const back = putt ? PUTT_BACK : BACK;
  const wait = back - (putt ? 3.6 : 4.6);
  const beyond = back + (putt ? 1.5 : 2);
  const go = gone - leash;
  director.along = Math.max(director.along, go <= wait || go >= beyond ? go : wait);
  behindView(land, from, play.target, putt, director.along, ballAt, out);
  // It looks at the ball, but keeps a part of its own mind: the horizon does not swing about.
  const far = Math.hypot(ball.x - out.x, ball.z - out.z);
  const want = far > 1.5 ? 0.85 : 0;
  out.toX = mix(out.toX, out.x + ((ball.x - out.x) / Math.max(far, 0.01)) * 60, want);
  out.toZ = mix(out.toZ, out.z + ((ball.z - out.z) / Math.max(far, 0.01)) * 60, want);
  const down = Math.atan2(out.y - ball.y, Math.max(far, 0.5));
  const pitch = Math.atan2(out.y - out.toY, 60);
  // The ball stays between a third and two thirds of the way down the picture.
  const half = Math.tan(out.fov / 2);
  const low = down - Math.atan(2 * (0.66 - 0.5) * half);
  const high = down - Math.atan(2 * (0.36 - 0.5) * half);
  out.toY = out.y - Math.tan(clamp(pitch, low, high)) * 60;
  return 'follow';
}

// ---- Round a place.

/** A slow circle round a place, looking at it. */
export function circleView(land: Land, x: number, z: number, radius: number, height: number, turn: number, out: View): View {
  const ground = land.heightAt(x, z);
  out.x = x + Math.sin(turn) * radius;
  out.z = z + Math.cos(turn) * radius;
  out.y = Math.max(ground + height, floorOf(land, out.x, out.z) + 1.6);
  out.toX = x;
  out.toY = ground + Math.min(1.3, height * 0.3);
  out.toZ = z;
  out.fov = 0.86;
  return out;
}

/** The part of an outfit that the player looks at. */
export type Fitting = 'hat' | 'top' | 'legs' | 'shoes';

/** How high the middle of the picture is for each, and how much of the golfer is in it from top to bottom, in metres. */
const FITTINGS: Record<Fitting, { high: number; span: number }> = {
  hat: { high: 1.43, span: 0.86 },
  top: { high: 1.24, span: 1.2 },
  legs: { high: 0.9, span: 2.05 },
  shoes: { high: 0.3, span: 0.95 },
};
const FITTING_FOV = 0.5;

/** The camera in front of the golfer while the player picks clothes. */
export interface Mirror {
  part: Fitting;
  /** How far the player has turned the golfer round, in radians. */
  turn: number;
  high: number;
  span: number;
}

export const newMirror = (): Mirror => ({ part: 'hat', turn: 0.6, ...FITTINGS.hat });

/**
 * Looks at a golfer that stands at a place with its front to `front`, a heading. The golfer is in the middle of
 * what the panels leave free.
 */
export function mirrorView(mirror: Mirror, land: Land, at: Spot, front: number, band: Band, dt: number, out: View): View {
  const goal = FITTINGS[mirror.part];
  const step = 1 - Math.exp(-dt * 6);
  mirror.high += (goal.high - mirror.high) * step;
  mirror.span += (goal.span - mirror.span) * step;
  const free = Math.max(0.2, 1 - band.top - band.bottom);
  const half = Math.tan(FITTING_FOV / 2);
  const far = mirror.span / (free * 2 * half);
  const ground = land.heightAt(at.x, at.z);
  const way = front + mirror.turn;
  out.x = at.x + Math.sin(way) * far;
  out.z = at.z - Math.cos(way) * far;
  out.y = Math.max(ground + mirror.high + 0.04 * far, floorOf(land, out.x, out.z) + 0.3);
  // The middle of the free part is above the middle of the picture: so the camera looks lower than the golfer.
  const above = Math.atan((1 - band.top * 2 - free) * half);
  const down = Math.atan((ground + mirror.high - out.y) / far) - above;
  out.toX = at.x;
  out.toZ = at.z;
  out.toY = out.y + Math.tan(down) * far;
  out.fov = FITTING_FOV;
  return out;
}

const SOFT: ReadonlySet<string> = new Set(['behind>above', 'above>behind', 'behind>follow', 'follow>behind', 'above>follow']);
const BLEND_TIME = 0.55;
/** How quickly the camera goes where it is wanted, for each kind of shot: the higher, the more at once. */
const RATES: Record<Shot, { place: number; aim: number }> = {
  intro: { place: 30, aim: 30 },
  behind: { place: 22, aim: 22 },
  above: { place: 14, aim: 14 },
  follow: { place: 9, aim: 9 },
  landing: { place: 30, aim: 7 },
  green: { place: 30, aim: 30 },
  course: { place: 30, aim: 30 },
};

const wanted = newView();

function copy(from: View, to: View): void {
  to.x = from.x;
  to.y = from.y;
  to.z = from.z;
  to.toX = from.toX;
  to.toY = from.toY;
  to.toZ = from.toZ;
  to.fov = from.fov;
}

function between(a: View, b: View, place: number, aim: number, out: View): void {
  out.x = mix(a.x, b.x, place);
  out.y = mix(a.y, b.y, place);
  out.z = mix(a.z, b.z, place);
  out.toX = mix(a.toX, b.toX, aim);
  out.toY = mix(a.toY, b.toY, aim);
  out.toZ = mix(a.toZ, b.toZ, aim);
  out.fov = mix(a.fov, b.fov, aim);
}

/**
 * The view for this moment of the round. `aspect` is the width of the picture over its height, and `band`
 * says how much of it the panels cover. The answer is the director's own view: it is the same object every time.
 */
export function direct(director: Director, play: Play, angle: Angle, dt: number, aspect: number, band: Band = NO_BAND): View {
  const { land } = play;
  let shot: Shot;
  if (play.phase === 'intro') {
    shot = 'intro';
    introView(play, wanted);
  } else if (play.phase === 'aim' && angle === 'above') {
    shot = 'above';
    // The map does not move while the player moves the mark on it: a finger must find the same place twice.
    if (director.shot !== 'above') aboveView(play, aspect, director.above, band);
    copy(director.above, wanted);
  } else if (play.phase === 'aim' || play.phase === 'swing') {
    shot = 'behind';
    behindView(land, play.round.ball, play.target, play.club === 'P', 0, ballPlace(band), wanted);
  } else if (play.phase === 'flight' || play.phase === 'result') {
    shot = flightView(director, play, aspect, ballPlace(band), wanted);
  } else if (play.phase === 'holeDone') {
    shot = 'green';
    circleView(land, play.pin.x, play.pin.z, 12, 4.2, play.time * 0.16 + 0.8, wanted);
  } else {
    shot = 'course';
    circleView(land, play.pin.x, play.pin.z, 46, 21, play.time * 0.07 + 2.4, wanted);
  }

  if (shot !== director.shot) {
    if (director.shot !== null && SOFT.has(`${director.shot}>${shot}`)) {
      copy(director.view, director.from);
      director.blend = 0;
    } else {
      copy(wanted, director.view);
      director.blend = 1;
      director.curtain = director.shot === null ? 0 : 1;
    }
    director.shot = shot;
  }
  director.curtain = Math.max(0, director.curtain - dt / 0.4);
  if (director.blend < 1) {
    director.blend = Math.min(1, director.blend + dt / BLEND_TIME);
    const share = smooth(director.blend);
    between(director.from, wanted, share, share, director.view);
  } else {
    const rate = RATES[shot];
    between(director.view, wanted, 1 - Math.exp(-rate.place * dt), 1 - Math.exp(-rate.aim * dt), director.view);
  }
  const view = director.view;
  view.y = Math.max(view.y, floorOf(land, view.x, view.z) + 0.6);
  return view;
}

// ---- Between the picture and the ground.

interface Basis {
  fx: number;
  fy: number;
  fz: number;
  rx: number;
  ry: number;
  rz: number;
  ux: number;
  uy: number;
  uz: number;
}

const basis: Basis = { fx: 0, fy: 0, fz: 0, rx: 0, ry: 0, rz: 0, ux: 0, uy: 0, uz: 0 };

/** Forward, right and up of a view. */
function basisOf(view: View): Basis {
  let fx = view.toX - view.x;
  let fy = view.toY - view.y;
  let fz = view.toZ - view.z;
  const size = Math.hypot(fx, fy, fz) || 1;
  fx /= size;
  fy /= size;
  fz /= size;
  // Right is forward turned a quarter round the way up.
  let rx = -fz;
  let rz = fx;
  const flat = Math.hypot(rx, rz) || 1;
  rx /= flat;
  rz /= flat;
  basis.fx = fx;
  basis.fy = fy;
  basis.fz = fz;
  basis.rx = rx;
  basis.ry = 0;
  basis.rz = rz;
  basis.ux = -rz * fy;
  basis.uy = rz * fx - rx * fz;
  basis.uz = rx * fy;
  return basis;
}

/**
 * The place on the ground under a point of the picture. `sx` and `sy` go from -1 to 1 from the middle,
 * to the right and upward. Null when the point is in the sky.
 */
export function pick(view: View, aspect: number, land: Land, sx: number, sy: number): Spot | null {
  const { fx, fy, fz, rx, rz, ux, uy, uz } = basisOf(view);
  const half = Math.tan(view.fov / 2);
  let dx = fx + rx * sx * half * aspect + ux * sy * half;
  let dy = fy + uy * sy * half;
  let dz = fz + rz * sx * half * aspect + uz * sy * half;
  const size = Math.hypot(dx, dy, dz);
  dx /= size;
  dy /= size;
  dz /= size;
  const over = (t: number): number => view.y + dy * t - floorOf(land, view.x + dx * t, view.z + dz * t);
  let near = 0;
  let far = 0.5;
  // In steps that grow with the distance, until the line is under the ground.
  while (over(far) > 0) {
    near = far;
    far += Math.max(0.5, far * 0.03);
    if (far > 4000) return null;
  }
  for (let round = 0; round < 12; round += 1) {
    const middle = (near + far) / 2;
    if (over(middle) > 0) near = middle;
    else far = middle;
  }
  return { x: view.x + dx * far, z: view.z + dz * far };
}

/**
 * Where a place in the world is on the picture: `x` and `y` from -1 to 1 from the middle, to the right and
 * upward, and `ahead` in metres in front of the camera. Behind the camera `ahead` is below 0.
 */
export function onScreen(view: View, aspect: number, x: number, y: number, z: number, out: { x: number; y: number; ahead: number } = { x: 0, y: 0, ahead: 0 }): { x: number; y: number; ahead: number } {
  const { fx, fy, fz, rx, rz, ux, uy, uz } = basisOf(view);
  const px = x - view.x;
  const py = y - view.y;
  const pz = z - view.z;
  const ahead = px * fx + py * fy + pz * fz;
  const half = Math.tan(view.fov / 2);
  const safe = Math.max(Math.abs(ahead), 0.0001);
  out.x = (px * rx + pz * rz) / safe / (half * aspect);
  out.y = (px * ux + py * uy + pz * uz) / safe / half;
  out.ahead = ahead;
  return out;
}

/** The direction on the map a view looks in: 0 is north. */
export function headingOf(view: View): number {
  return Math.atan2(view.toX - view.x, -(view.toZ - view.z));
}
