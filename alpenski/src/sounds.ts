/** What the player hears and feels. */
import { audio, haptics, type Sound } from '@wylnn/sdk';
import beepSound from '../assets/sounds/beep.wav';
import bigSound from '../assets/sounds/big.wav';
import boxOnSound from '../assets/sounds/boxOn.wav';
import carveSound from '../assets/sounds/carve.wav';
import crashSound from '../assets/sounds/crash.wav';
import finishSound from '../assets/sounds/finish.wav';
import flipSound from '../assets/sounds/flip.wav';
import flowSound from '../assets/sounds/flow.wav';
import glideSound from '../assets/sounds/glide.wav';
import goSound from '../assets/sounds/go.wav';
import grabSound from '../assets/sounds/grab.wav';
import heavySound from '../assets/sounds/heavy.wav';
import landSound from '../assets/sounds/land.wav';
import liftSound from '../assets/sounds/lift.wav';
import perfectSound from '../assets/sounds/perfect.wav';
import popSound from '../assets/sounds/pop.wav';
import powderSound from '../assets/sounds/powder.wav';
import railSound from '../assets/sounds/rail.wav';
import railOnSound from '../assets/sounds/railOn.wav';
import releaseSound from '../assets/sounds/release.wav';
import shakySound from '../assets/sounds/shaky.wav';
import spinSound from '../assets/sounds/spin.wav';
import starSound from '../assets/sounds/star.wav';
import trickSound from '../assets/sounds/trick.wav';
import uiSound from '../assets/sounds/ui.wav';
import windSound from '../assets/sounds/wind.wav';
import { clamp } from './math/numbers';
import type { Effects } from './sim/effects';
import type { Cue } from './sim/session';

interface Entry {
  sound?: number;
  volume?: number;
  feel?: () => void;
}

const CUES: Record<Cue, Entry> = {
  go: { sound: goSound, volume: 0.5, feel: () => haptics.impact('medium') },
  pop: { sound: popSound, volume: 0.6, feel: () => haptics.impact('light') },
  lift: { sound: liftSound, volume: 0.6, feel: () => haptics.impact('medium') },
  flip: { sound: flipSound, volume: 0.6 },
  spin: { sound: spinSound, volume: 0.5 },
  grab: { sound: grabSound, volume: 0.6, feel: () => haptics.selection() },
  land: { sound: landSound, volume: 0.6, feel: () => haptics.impact('medium') },
  heavy: { sound: heavySound, volume: 0.75, feel: () => haptics.impact('heavy') },
  rail: { sound: railOnSound, volume: 0.55, feel: () => haptics.impact('medium') },
  box: { sound: boxOnSound, volume: 0.55, feel: () => haptics.impact('medium') },
  perfect: { sound: perfectSound, volume: 0.4, feel: () => haptics.notify('success') },
  trick: { sound: trickSound, volume: 0.35 },
  big: { sound: bigSound, volume: 0.6 },
  shaky: { sound: shakySound, volume: 0.6, feel: () => haptics.notify('warning') },
  fall: { sound: crashSound, volume: 0.9, feel: () => haptics.notify('error') },
  release: { sound: releaseSound, volume: 0.5 },
  flow: { sound: flowSound, volume: 0.4, feel: () => haptics.selection() },
  finish: { sound: finishSound, volume: 0.75, feel: () => haptics.notify('success') },
};

export type Sign = 'beep' | 'ui' | 'star';
const SIGNS: Record<Sign, Entry> = {
  beep: { sound: beepSound, volume: 0.35 },
  ui: { sound: uiSound, volume: 0.4, feel: () => haptics.selection() },
  star: { sound: starSound, volume: 0.6, feel: () => haptics.impact('medium') },
};

function play({ sound: file, volume, feel }: Entry, sound: boolean): void {
  feel?.();
  if (sound && file !== undefined) audio.play(file, { volume });
}

/** Plays what has happened since the last picture. */
export function playCues(cues: Cue[], sound: boolean): void {
  for (const cue of cues) play(CUES[cue], sound);
  cues.length = 0;
}

export const playSign = (sign: Sign, sound: boolean): void => play(SIGNS[sign], sound);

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
  hear(loops.rail, now.rail ? clamp(speed / 9, 0.05, 1.3) * 0.5 : 0);
}
