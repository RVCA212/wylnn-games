/** A ride: the simulation, what the thumbs do with it, and what there is to tell about it. No drawing here. */
import { PARK, type Spot } from '../core/baner';
import { emptyInput, type Controls } from '../core/controller';
import { pakUd, type PackedPose } from '../core/reach';
import { Sim, type SimEvent } from '../core/sim';
import type { Unpacked } from '../world/pack';
import { callOf, type Call } from './calls';
import { lessonOf, watch, type Coach } from './coach';
import { noEffects, readEffects, type Effects } from './effects';
import { leaving, type Pads } from './thumbs';

export const SPOTS: readonly Spot[] = PARK.spawns;
export const spotOf = (name: string): Spot => SPOTS.find(({ navn }) => navn === name) ?? SPOTS[0]!;
/** Metres down the park where nothing more comes. */
const BOTTOM = 408;

/** What the app and the ear get to know after a picture. */
export type Cue = { type: 'land' | 'pop' | 'grab' | 'rail' | 'box' | 'crash' | 'release' | 'trick' | 'best'; strength: number };

/** The numbers on the picture. */
export interface Hud {
  speed: number;
  /** While in the air: how far it has turned, and the grab. */
  turned: string;
  grab: string;
  holding: boolean;
  call: Call | null;
  lesson: string | null;
  key: string;
}

export interface Run {
  sim: Sim;
  controls: Controls;
  /** Place and turn of the 24 parts of the body and the skis. */
  S: Float32Array;
  effects: Effects;
  cues: Cue[];
  call: Call | null;
  coach: Coach;
  /** The most points that one trick has ever given. */
  best: number;
  /** Seconds since the last rail, so that a short hop on it does not ring again. */
  offRail: number;
  /** Goes up with each new start. */
  starts: number;
}

/** Poses: see `tools/bake-poses.mjs`. */
export interface PoseNotes {
  keys: string[];
  wide: number;
}

export function createRun({ best, step, spot }: { best: number; step: number; spot: string }): Run {
  const sim = new Sim({ map: PARK });
  const run: Run = { sim, controls: emptyInput(), S: new Float32Array(sim.rider.n * 7), effects: noEffects(), cues: [], call: null, coach: { step, turned: 0 }, best, offRail: 1, starts: 0 };
  start(run, spotOf(spot));
  return run;
}

/** Hands over the poses that were found beforehand. */
export function learnPoses({ sim: { rider } }: Run, file: Unpacked<PoseNotes>): void {
  const rows = file.floats('rows');
  const { keys, wide } = file.notes;
  const long = wide - 14;
  keys.forEach((key, i) => {
    const row = Array.from(rows.subarray(i * wide, (i + 1) * wide));
    const [cost, inertia, gap, slack, shoulder] = row.slice(-5) as [number, number, number, number, number];
    const pose: PackedPose = [row.slice(0, 3), row.slice(3, 3 + long), row.slice(3 + long, 6 + long), row.slice(6 + long, 9 + long), cost, inertia, gap, slack, shoulder];
    rider.grabCache[key] ??= pakUd(rider, pose);
  });
}

export function start(run: Run, spot: Spot = run.sim.spawn): void {
  run.sim.respawn(spot);
  run.sim.drain();
  run.sim.snapshot(run.S);
  readEffects(run.sim, run.effects);
  run.call = null;
  run.cues.length = 0;
  run.offRail = 1;
  run.starts += 1;
}

const ground = {};
/** The sounds of the ride, from what was before a step and what is after it. */
function listen(run: Run, before: Readonly<Effects>, dt: number, events: readonly SimEvent[]): void {
  const { effects: now, cues, S, sim } = run;
  if (now.rail && !before.rail && run.offRail > 0.15) cues.push({ type: now.rail === 2 ? 'box' : 'rail', strength: 0.4 + Math.min(0.6, now.speed / 20) });
  run.offRail = now.rail ? 0 : run.offRail + dt;
  if (now.ground && !before.ground && before.air > 0.16 && !now.rail) {
    const n = sim.terrain.sample(S[0]!, S[2]!, ground);
    cues.push({ type: 'land', strength: Math.min(1.1, Math.max(0.08, -(before.vx * n.nx + before.vy * n.ny + before.vz * n.nz) / 8.5)) });
  }
  if (!now.ground && before.ground && before.load > 1.3) cues.push({ type: 'pop', strength: 0.6 });
  for (const hand of [0, 1] as const) if (now.grabs[hand] && !before.grabs[hand]) cues.push({ type: 'grab', strength: 0.8 });
  if (now.crashed && !before.crashed) cues.push({ type: 'crash', strength: Math.min(1, Math.max(0.3, before.speed / 18)) });
  for (const { type, trick } of events) {
    if (type === 'release') cues.push({ type: 'release', strength: 1 });
    if (type === 'trick' && trick?.text) cues.push({ type: run.best > 0 && trick.pts > run.best ? 'best' : 'trick', strength: Math.min(1, trick.pts / 2500) });
  }
}

const last = noEffects();
/** Lets `dt` seconds go by. Gives back the seconds that went by for the skier. */
export function step(run: Run, pads: Pads | null, dt: number, inverted: boolean): number {
  const { sim, effects } = run;
  if (pads) pads.read(run.controls, dt, leaving(sim.ctrl), inverted);
  const from = sim.time;
  Object.assign(last, effects, { grabs: [...effects.grabs] });
  sim.advance(dt, run.controls);
  const passed = sim.time - from;
  if (passed > 0) {
    sim.snapshot(run.S);
    if (!run.S.every(Number.isFinite)) {
      // A safety net: when the numbers break, the ride begins again.
      console.warn('The physics broke and was restarted');
      const spot = sim.spawn;
      const { grabCache } = sim.rider;
      run.sim = new Sim({ map: PARK });
      run.sim.rider.grabCache = grabCache;
      start(run, spot);
      return 0;
    }
    readEffects(sim, effects);
    // The steps of the simulation do not end when the picture does. What is left over is a glide of a few centimetres, and without it the skier would tremble.
    for (let i = 0; i < run.S.length; i += 7) {
      run.S[i]! += effects.vx * sim.acc;
      run.S[i + 1]! += effects.vy * sim.acc;
      run.S[i + 2]! += effects.vz * sim.acc;
    }
  }
  const events = sim.drain();
  listen(run, last, passed, events);
  run.call = callOf(events, run.best, (run.call?.id ?? 0) + 1) ?? run.call;
  for (const { type, trick } of events) if (type === 'trick' && trick) run.best = Math.max(run.best, trick.pts);
  watch(run.coach, sim, passed, events);
  return passed;
}

export function hudOf(run: Run): Hud {
  const { sim, effects, call } = run;
  const { air } = sim.tricks;
  const speed = Math.round(Math.hypot(effects.vx, effects.vy, effects.vz) * 3.6);
  let turned = '';
  let grab = '';
  if (air && air.t > 0.25 && !sim.ctrl.grounded) {
    const most = (Math.max(Math.abs(air.spin), Math.abs(air.flip)) * 180) / Math.PI;
    if (most > 60) turned = `${Math.floor(most / 10) * 10}°`;
    const held = air.grabs.filter(({ t }) => t > 0.05).at(-1);
    if (held) grab = `${held.navn} ${held.t.toFixed(1)} s`;
  }
  const holding = effects.grabs[0] || effects.grabs[1];
  const atBottom = -sim.rider.com.z > BOTTOM && !effects.crashed;
  const lesson = atBottom ? 'That was the whole park. Tap the arrow to go again' : lessonOf(run.coach);
  return { speed, turned, grab, holding, call, lesson, key: `${speed}|${turned}|${grab}|${holding}|${call?.id ?? 0}|${lesson}` };
}
