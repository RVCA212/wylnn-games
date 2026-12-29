/**
 * Puts a round as it stands on the stage, once for every picture: the ball and its shadow, the golfer in
 * the swing, the flag, the marks for aiming, the line of the shot, the trail behind the ball, and the meter.
 */
import { act, newActing, type Acting } from '../golfer/manner';
import { newManner, type HoldName } from '../golfer/rig';
import { SUN } from '../course/sun';
import { distance } from '../sim/aim';
import { BALL_RADIUS } from '../sim/ball';
import type { Land } from '../course/land';
import { mirrorView, type Band, type Mirror, type View } from '../sim/camera';
import { windowFor, type ClubId, type Contact, type ShotType } from '../sim/clubs';
import { meterOf, swingOf, type Play } from '../sim/play';
import type { MeterPicture } from './overlay';
import { METER_BALL } from './overlay';
import type { Stage } from './stage';

/** Where on the screen the meter is, in points. */
export interface Bar {
  x: number;
  y: number;
  width: number;
  height: number;
}

const TRAIL = 200;
const PATH = 256;

export interface Showing {
  /** The places the ball has been on this shot. */
  trail: Float32Array;
  trailCount: number;
  trailGap: number;
  trailFor: number;
  /** The line of the shot, lifted off the ground a little. */
  path: Float32Array;
  /** How far the flag is in the hole: 0 is out. */
  flag: number;
  acting: Acting;
  meter: MeterPicture;
}

export function newShowing(): Showing {
  return {
    trail: new Float32Array(TRAIL * 3),
    trailCount: 0,
    trailGap: 0.3,
    trailFor: -1,
    path: new Float32Array(PATH * 3),
    flag: 1,
    acting: newActing(),
    meter: { x: 0, y: 0, width: 1, height: 1, shown: 0, power: 0, target: 0, snap: 0, cursor: -1, window: 0.2, perfect: 0.2, tapped: -1, grade: 0 },
  };
}

/** How the golfer holds the club for a shot. */
export function holdOf(club: ClubId, type: ShotType): HoldName {
  if (club === 'P') return 'putter';
  if (type === 'chip') return 'chip';
  if (type === 'splash' || type === 'flop') return 'wedge';
  if (club === 'D' || club === '3W' || club === '5W') return 'wood';
  if (club === '4i' || club === '5i') return 'long';
  if (club === 'PW' || club === 'GW' || club === 'SW' || club === 'LW') return 'wedge';
  return 'iron';
}

/** How bad a strike was, from 0 to 1, for the color of its mark on the meter. */
export const GRADES: Record<Contact, number> = { perfect: 0, good: 0.3, fair: 0.55, poor: 0.8, fat: 1, thin: 1 };

/** A metre of height moves a shadow this far over the ground. */
const SHADE_X = -SUN.x / SUN.y;
const SHADE_Z = -SUN.z / SUN.y;
const FLAG_HEIGHT = 2.25;

const smoothstep = (from: number, to: number, value: number): number => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

function addToTrail(showing: Showing, x: number, y: number, z: number): void {
  const { trail } = showing;
  if (showing.trailCount > 0) {
    const last = (showing.trailCount - 1) * 3;
    if (Math.hypot(x - trail[last]!, y - trail[last + 1]!, z - trail[last + 2]!) < showing.trailGap) return;
  }
  if (showing.trailCount >= TRAIL) {
    // Full: every other place goes, and from now on the places are twice as far apart.
    for (let i = 0; i < TRAIL / 2; i += 1) {
      trail[i * 3] = trail[i * 6]!;
      trail[i * 3 + 1] = trail[i * 6 + 1]!;
      trail[i * 3 + 2] = trail[i * 6 + 2]!;
    }
    showing.trailCount = TRAIL / 2;
    showing.trailGap *= 2;
  }
  const at = showing.trailCount * 3;
  trail[at] = x;
  trail[at + 1] = y;
  trail[at + 2] = z;
  showing.trailCount += 1;
}

/** Sets the meter's picture for this moment. Says false when there is nothing to show. */
function readMeter(play: Play, now: number, bar: Bar | null, out: MeterPicture): boolean {
  if (!bar) return false;
  const { level } = play;
  out.x = bar.x;
  out.y = bar.y;
  out.width = bar.width;
  out.height = bar.height;
  out.target = play.plan.power;
  out.snap = level.snap;
  out.perfect = level.perfect;
  out.cursor = -1;
  out.tapped = -1;
  out.grade = 0;
  out.power = 0;
  /** The latest a tap can be shown: at the left end of the bar. */
  const latest = 1 / (1 - METER_BALL);
  if (play.phase === 'aim') {
    out.shown = 0.92;
    out.window = windowFor(play.plan, play.lie, level, play.plan.power) / level.down;
    return true;
  }
  const swung = play.lastSwing;
  if (play.phase === 'swing') {
    const read = meterOf(play, now);
    out.shown = 1;
    out.power = read.power;
    out.window = windowFor(play.plan, play.lie, level, read.phase === 'back' ? play.plan.power : play.meter.power) / level.down;
    if (read.phase === 'down') {
      // The line is shown where the player's own timing has it: see `habit`.
      out.cursor = Math.min(latest, Math.max(0, read.down - play.habit / level.down));
    } else if (read.phase === 'done' && swung) {
      out.tapped = Math.min(latest, Math.max(0, 1 + swung.timing / level.down));
      out.grade = GRADES[swung.contact];
    }
    return true;
  }
  if ((play.phase === 'flight' || play.phase === 'result') && swung) {
    const gone = play.phase === 'flight' ? play.time : 9;
    out.shown = 1 - smoothstep(1.1, 1.6, gone);
    if (out.shown <= 0.01) return false;
    out.power = swung.power;
    out.window = windowFor(play.plan, play.lie, level, swung.power) / level.down;
    out.tapped = Math.min(latest, Math.max(0, 1 + swung.timing / level.down));
    out.grade = GRADES[swung.contact];
    return true;
  }
  return false;
}

/**
 * Shows the round on the stage and draws the picture.
 * `now` is the time on the clock the taps use, `curtain` the dark of a cut, and `bar` where the meter is.
 */
export function showPlay(stage: Stage, showing: Showing, play: Play, view: View, now: number, dt: number, curtain: number, bar: Bar | null, detail = 1): void {
  const { land, pin, phase } = play;
  const { ground } = stage;
  const moving = phase === 'flight' || phase === 'result';
  const aiming = phase === 'aim' || phase === 'swing';
  const from = moving ? play.shotFrom : play.round.ball;
  const putt = play.club === 'P';
  /** A camera that looks through a long lens makes lines look wider. */
  const zoom = Math.tan(view.fov / 2) / Math.tan(0.48);

  stage.weather(play.round.setup.weather, play.conditions.wet, play.conditions.windX, play.conditions.windZ);

  // ---- The ball and its shadow.
  let bx = play.round.ball.x;
  let bz = play.round.ball.z;
  let by = land.heightAt(bx, bz) + BALL_RADIUS;
  let seen = phase !== 'holeDone' && phase !== 'roundDone';
  if (moving) {
    bx = play.ball.x;
    by = play.ball.y;
    bz = play.ball.z;
    seen = play.ball.state !== 'water' && play.ball.state !== 'holed';
  }
  stage.ball.move(bx, by, bz, seen);
  const eyeFar = Math.hypot(view.x - bx, view.y - by, view.z - bz);
  if (seen) {
    let high = Math.max(0, by - BALL_RADIUS - land.heightAt(bx, bz));
    let sx = bx + SHADE_X * high;
    let sz = bz + SHADE_Z * high;
    high = Math.max(0, by - BALL_RADIUS - land.heightAt(sx, sz));
    sx = bx + SHADE_X * high;
    sz = bz + SHADE_Z * high;
    ground.ballShadow(sx, sz, Math.max(BALL_RADIUS * 1.6, eyeFar * 0.0027) * (1 + high * 0.03), 0.62 / (1 + high * 0.04));
  } else {
    ground.ballShadow(0, 0, 1, 0);
  }

  // ---- The flag. It is taken out for a putt from near the hole.
  const toHole = Math.hypot(bx - pin.x, bz - pin.z);
  const out = putt && (aiming || moving) && toHole < 9 && land.surfaceAt(from.x, from.z) === 'green';
  showing.flag += ((out ? 0 : 1) - showing.flag) * (1 - Math.exp(-dt * 7));
  const pinY = land.heightAt(pin.x, pin.z);
  stage.flag.move(pin.x, pinY, pin.z, showing.flag);
  ground.cup(pin.x, pin.z, true);
  ground.cast(0, pin.x, pin.z, pin.x + SHADE_X * FLAG_HEIGHT * showing.flag, pin.z + SHADE_Z * FLAG_HEIGHT * showing.flag, 0.07, showing.flag > 0.5 ? 0.42 : 0);

  // ---- The golfer.
  const manner = act(showing.acting, play, dt);
  if (phase === 'holeDone' || phase === 'roundDone') {
    stage.golfer.hide();
  } else {
    stage.golfer.pose(from.x, from.z, play.plan.heading, holdOf(play.club, play.type), swingOf(play, now), manner, land.heightAt);
  }

  // ---- What helps to aim: the mark, where the ball should stop, the line there, and the lines on the green.
  const guides = phase === 'aim' ? 1 : phase === 'swing' ? 0.6 : 0;
  const markFar = distance(from, play.target);
  const markEye = Math.hypot(view.x - play.target.x, view.y - land.heightAt(play.target.x, play.target.z), view.z - play.target.z);
  // From high above, the ball and the hole are too small to see: each gets a spot.
  const downward = (view.y - view.toY) / (Math.hypot(view.x - view.toX, view.y - view.toY, view.z - view.toZ) || 1);
  const map = guides * smoothstep(0.8, 0.95, downward) * smoothstep(50, 110, eyeFar);
  if (guides > 0) {
    ground.mark(0, { x: play.target.x, z: play.target.z, radius: putt ? Math.max(0.09, markEye * 0.012) : Math.max(0.45, markEye * 0.017), show: guides, tint: 0, spot: false });
    const rest = play.preview.rest;
    const restEye = Math.hypot(view.x - rest.x, view.y - land.heightAt(rest.x, rest.z), view.z - rest.z);
    const showRest = !putt && play.preview.state !== 'water' && distance(rest, play.target) > 1.5;
    ground.mark(1, showRest ? { x: rest.x, z: rest.z, radius: Math.max(0.16, restEye * 0.0065), show: guides, tint: 1, spot: true } : null);
    stage.beacon.move(play.target.x, land.heightAt(play.target.x, play.target.z), play.target.z, guides * smoothstep(14, 30, markFar));
    // The line of the shot. On the ground it is lifted a little, so that it does not flicker in the grass.
    const preview = play.preview;
    const count = Math.max(0, Math.min(PATH, Math.round(preview.count * play.reveal)));
    for (let i = 0; i < count; i += 1) {
      const x = preview.points[i * 3]!;
      const y = preview.points[i * 3 + 1]!;
      const z = preview.points[i * 3 + 2]!;
      const far = Math.hypot(view.x - x, view.y - y, view.z - z);
      showing.path[i * 3] = x;
      showing.path[i * 3 + 1] = i === 0 || i >= preview.landedAt || putt ? Math.max(y, land.heightAt(x, z) + BALL_RADIUS) + 0.03 + far * 0.0005 : y;
      showing.path[i * 3 + 2] = z;
    }
    stage.path.set(showing.path, count, view, (putt ? 0.0017 : 0.0021) * zoom, guides, putt ? count : preview.landedAt);
  } else {
    ground.mark(0, null);
    ground.mark(1, null);
    stage.beacon.move(0, 0, 0, 0);
    stage.path.hide();
  }
  ground.mark(2, map > 0.01 ? { x: from.x, z: from.z, radius: eyeFar * 0.0075, show: map, tint: 0, spot: true } : null);
  ground.mark(3, map > 0.01 ? { x: pin.x, z: pin.z, radius: Math.hypot(view.x - pin.x, view.y - pinY, view.z - pin.z) * 0.0075, show: map, tint: 3, spot: true } : null);
  // The lines on the green: for a putt, and for a little shot onto it.
  const nearGreen = putt || (land.surfaceAt(play.target.x, play.target.z) === 'green' && markFar < 45);
  if (nearGreen && (aiming || moving)) {
    const reach = Math.max(7, distance(from, pin) * 0.5 + 6);
    ground.grid((from.x + pin.x) / 2, (from.z + pin.z) / 2, reach, aiming ? 1 : 0.5);
  } else {
    ground.grid(0, 0, 1, 0);
  }

  // ---- The trail behind the ball.
  if (phase === 'flight') {
    if (showing.trailFor !== play.round.shots) {
      showing.trailFor = play.round.shots;
      showing.trailCount = 0;
      showing.trailGap = putt ? 0.08 : 0.3;
      addToTrail(showing, play.shotFrom.x, land.heightAt(play.shotFrom.x, play.shotFrom.z) + BALL_RADIUS + 0.02, play.shotFrom.z);
    }
    addToTrail(showing, bx, by + 0.02, bz);
  }
  if (moving && showing.trailCount > 1 && showing.trailFor === (phase === 'flight' ? play.round.shots : play.round.shots - 1)) {
    const fade = phase === 'flight' ? 1 : 1 - smoothstep(0.3, 1.4, play.time);
    stage.trail.set(showing.trail, showing.trailCount, view, (putt ? 0.0013 : 0.002) * zoom, fade);
  } else {
    stage.trail.hide();
  }

  // ---- The meter, and the dark of a cut.
  stage.overlay.meter(readMeter(play, now, bar, showing.meter) ? showing.meter : null);
  stage.overlay.curtain(curtain);
  stage.draw(view, dt, detail);
}

/** Draws the course without a round on it, for the pictures behind the menus. */
export function showScene(stage: Stage, view: View, dt: number, curtain = 0): void {
  stage.golfer.hide();
  drawScene(stage, view, dt, curtain);
}

/** The golfer puts clothes on at the eleventh tee, with the sea behind. The front is to the sun, but not straight. */
const FITTING_HOLE = 10;
const FITTING_FRONT = Math.atan2(SUN.x, -SUN.z) + 0.75;

/** Draws the golfer for the player to dress. `time` is how long the page has been open. */
export function showMirror(stage: Stage, land: Land, mirror: Mirror, band: Band, time: number, dt: number, view: View): void {
  const { tee } = land.course.holes[FITTING_HOLE]!;
  const manner = newManner();
  manner.rest = 1;
  manner.look = 1;
  manner.breath = Math.sin(time * 1.5);
  // It looks a little toward the player, but not all the way: a hat shows best from the side.
  const turn = Math.atan2(Math.sin(mirror.turn), Math.cos(mirror.turn));
  manner.turn = -0.45 * turn * (1 - smoothstep(1.4, 2.6, Math.abs(turn)));
  stage.weather('breeze', 0, 2, 2);
  // The shot goes to the left of the golfer: that is a quarter turn from its front.
  stage.golfer.pose(tee.x, tee.z, FITTING_FRONT - Math.PI / 2, 'putter', { part: 'through', at: 0 }, manner, land.heightAt);
  mirrorView(mirror, land, stage.golfer.feet, FITTING_FRONT, band, dt, view);
  drawScene(stage, view, dt, 1 - smoothstep(0, 0.35, time));
}

function drawScene(stage: Stage, view: View, dt: number, curtain: number): void {
  const { ground } = stage;
  stage.ball.move(0, 0, 0, false);
  ground.ballShadow(0, 0, 1, 0);
  ground.cast(0, 0, 0, 0, 0, 1, 0);
  for (let i = 0; i < 4; i += 1) ground.mark(i, null);
  ground.grid(0, 0, 1, 0);
  stage.beacon.move(0, 0, 0, 0);
  stage.path.hide();
  stage.trail.hide();
  stage.overlay.meter(null);
  stage.overlay.curtain(curtain);
  stage.draw(view, dt);
}
