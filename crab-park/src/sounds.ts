/** What the player hears and feels. */
import { audio, haptics, type Sound } from '@wylnn/sdk';
import bestSound from '../assets/sounds/best.wav';
import boxOn from '../assets/sounds/boxOn.wav';
import carveSound from '../assets/sounds/carve.wav';
import crashSound from '../assets/sounds/crash.wav';
import glideSound from '../assets/sounds/glide.wav';
import grabSound from '../assets/sounds/grab.wav';
import heavySound from '../assets/sounds/heavy.wav';
import landSound from '../assets/sounds/land.wav';
import popSound from '../assets/sounds/pop.wav';
import powderSound from '../assets/sounds/powder.wav';
import railSound from '../assets/sounds/rail.wav';
import railOn from '../assets/sounds/railOn.wav';
import releaseSound from '../assets/sounds/release.wav';
import trickSound from '../assets/sounds/trick.wav';
import uiSound from '../assets/sounds/ui.wav';
import windSound from '../assets/sounds/wind.wav';
import type { Effects } from './ride/effects';
import type { Cue } from './ride/run';

const clamp = (x: number, from: number, to: number): number => Math.min(to, Math.max(from, x));

export function playCues(cues: Cue[], sound: boolean): void {
  for (const { type, strength } of cues) {
    let file = 0;
    let volume = 0.6;
    if (type === 'land') {
      const hard = strength > 0.6;
      [file, volume] = [hard ? heavySound : landSound, clamp(hard ? strength * 0.85 : 0.2 + strength * 0.9, 0, 1)];
      if (strength > 0.18) haptics.impact(hard ? 'heavy' : 'medium');
    } else if (type === 'pop') file = popSound;
    else if (type === 'grab') {
      file = grabSound;
      haptics.selection();
    } else if (type === 'rail' || type === 'box') {
      [file, volume] = [type === 'rail' ? railOn : boxOn, strength * 0.7];
      haptics.impact('medium');
    } else if (type === 'crash') {
      [file, volume] = [crashSound, 0.45 + strength * 0.5];
      haptics.notify('error');
    } else if (type === 'release') [file, volume] = [releaseSound, 0.5];
    else if (type === 'trick') [file, volume] = [trickSound, 0.28];
    else {
      [file, volume] = [bestSound, 0.45];
      haptics.notify('success');
    }
    if (sound) audio.play(file, { volume });
  }
  cues.length = 0;
}

export function click(sound: boolean): void {
  haptics.selection();
  if (sound) audio.play(uiSound, { volume: 0.4 });
}

// ---------------------------------------------------------------------------
// The sounds that go on for as long as the ride does

/** A sound that goes on cannot be made louder, only begun again. So each of them is heard in a few steps of loudness. */
const STEPS = [0, 0.09, 0.18, 0.3, 0.44, 0.62];

interface Loop {
  file: number;
  now: Sound | null;
  step: number;
}
export type Loops = Record<'wind' | 'glide' | 'carve' | 'powder' | 'rail', Loop>;

export const createLoops = (): Loops => {
  const loop = (file: number): Loop => ({ file, now: null, step: 0 });
  return { wind: loop(windSound), glide: loop(glideSound), carve: loop(carveSound), powder: loop(powderSound), rail: loop(railSound) };
};

function hear(loop: Loop, volume: number): void {
  let { step } = loop;
  while (step < STEPS.length - 1 && volume > (STEPS[step]! + STEPS[step + 1]!) / 2) step += 1;
  // It goes down again only well below, so that the sound does not flutter.
  while (step > 0 && volume < STEPS[step - 1]! * 0.8 + STEPS[step]! * 0.2) step -= 1;
  if (volume < 0.015) step = 0;
  if (step === loop.step) return;
  const before = loop.now;
  loop.now = step > 0 ? audio.play(loop.file, { loop: true, volume: STEPS[step]! }) : null;
  before?.stop();
  loop.step = step;
}

/** Starts and stops these sounds to fit the ride. `null`: all is quiet. The formulas are those of the browser game. */
export function hum(loops: Loops, now: Effects | null): void {
  if (!now) {
    for (const loop of Object.values(loops)) hear(loop, 0);
    return;
  }
  const { skis, speed } = now;
  let load = 0;
  let slip = 0;
  let powder = 0;
  let edge = 0;
  for (const ski of skis) {
    load += ski.load;
    powder = Math.max(powder, ski.powder);
    if (ski.load > 20) [slip, edge] = [Math.max(slip, ski.slip), Math.max(edge, ski.edge)];
  }
  const pressed = now.rail ? 0 : clamp(load / 900, 0, 1.4);
  const hard = clamp(1 - powder * 6, 0, 1);
  const rush = clamp(Math.hypot(now.vx, now.vy, now.vz) / 24, 0, 1.4);
  hear(loops.wind, rush ** 1.6 * 0.5 * (now.ground ? 1 : 1.35));
  hear(loops.glide, pressed * clamp(speed / 20, 0, 1.2) * 0.3 * hard);
  hear(loops.carve, pressed * (clamp(slip / 3.2, 0, 1.3) * 0.55 + edge * clamp(speed / 16, 0, 1) * 0.2) * hard);
  hear(loops.powder, now.crashed ? clamp(speed / 9, 0, 1) * 0.6 : pressed * clamp(powder * 5, 0, 1) * clamp(speed / 12, 0, 1.3) * 0.6);
  hear(loops.rail, now.rail ? clamp(0.35 + now.railForce / 1500, 0, 1.3) * clamp(speed / 7, 0.05, 1.3) * 0.5 : 0);
}
