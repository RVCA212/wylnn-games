/** What the player hears and feels. */
import { audio, haptics, type Sound } from '@wylnn/sdk';
import beepSound from '../assets/sounds/beep.wav';
import bigSound from '../assets/sounds/big.wav';
import carveSound from '../assets/sounds/carve.wav';
import fallSound from '../assets/sounds/fall.wav';
import finishSound from '../assets/sounds/finish.wav';
import flipSound from '../assets/sounds/flip.wav';
import flowSound from '../assets/sounds/flow.wav';
import gate1 from '../assets/sounds/gate1.wav';
import gate2 from '../assets/sounds/gate2.wav';
import gate3 from '../assets/sounds/gate3.wav';
import gate4 from '../assets/sounds/gate4.wav';
import gate5 from '../assets/sounds/gate5.wav';
import gate6 from '../assets/sounds/gate6.wav';
import glideSound from '../assets/sounds/glide.wav';
import goSound from '../assets/sounds/go.wav';
import grabSound from '../assets/sounds/grab.wav';
import heavySound from '../assets/sounds/heavy.wav';
import landSound from '../assets/sounds/land.wav';
import liftSound from '../assets/sounds/lift.wav';
import missSound from '../assets/sounds/miss.wav';
import perfectSound from '../assets/sounds/perfect.wav';
import popSound from '../assets/sounds/pop.wav';
import shakySound from '../assets/sounds/shaky.wav';
import spinSound from '../assets/sounds/spin.wav';
import starSound from '../assets/sounds/star.wav';
import treeSound from '../assets/sounds/tree.wav';
import trickSound from '../assets/sounds/trick.wav';
import uiSound from '../assets/sounds/ui.wav';
import windSound from '../assets/sounds/wind.wav';
import type { Cue, Session } from './sim/session';

interface Entry {
  sound?: number;
  volume?: number;
  feel?: () => void;
}

const CUES: Record<Cue, Entry> = {
  go: { sound: goSound, volume: 0.5, feel: () => haptics.impact('medium') },
  pop: { sound: popSound, volume: 0.7, feel: () => haptics.impact('light') },
  lift: { sound: liftSound, volume: 0.7, feel: () => haptics.impact('medium') },
  flip: { sound: flipSound, volume: 0.6 },
  spin: { sound: spinSound, volume: 0.5 },
  grab: { sound: grabSound, volume: 0.6, feel: () => haptics.selection() },
  land: { sound: landSound, volume: 0.7, feel: () => haptics.impact('medium') },
  heavy: { sound: heavySound, volume: 0.85, feel: () => haptics.impact('heavy') },
  perfect: { sound: perfectSound, volume: 0.4, feel: () => haptics.notify('success') },
  trick: { sound: trickSound, volume: 0.5 },
  big: { sound: bigSound, volume: 0.6 },
  shaky: { sound: shakySound, volume: 0.6, feel: () => haptics.notify('warning') },
  fall: { sound: fallSound, volume: 0.9, feel: () => haptics.notify('error') },
  tree: { sound: treeSound, volume: 0.9, feel: () => haptics.notify('error') },
  net: { sound: shakySound, volume: 0.35, feel: () => haptics.impact('medium') },
  up: {},
  // Its sound depends on how many there were in a row, see below.
  gate: { feel: () => haptics.impact('light') },
  miss: { sound: missSound, volume: 0.4 },
  flow: { sound: flowSound, volume: 0.4, feel: () => haptics.selection() },
  finish: { sound: finishSound, volume: 0.75, feel: () => haptics.notify('success') },
};
const GATES = [gate1, gate2, gate3, gate4, gate5, gate6] as const;

/** Plays what has happened since the last picture. */
export function playCues(session: Session, sound: boolean): void {
  for (const cue of session.cues) {
    const { sound: file, volume, feel } = CUES[cue];
    feel?.();
    if (!sound) continue;
    if (file !== undefined) audio.play(file, { volume });
    else if (cue === 'gate') audio.play(GATES[Math.min(GATES.length, Math.max(1, session.chain)) - 1]!, { volume: 0.4 });
  }
  session.cues.length = 0;
}

export type Sign = 'beep' | 'ui' | 'star';
const SIGNS: Record<Sign, Entry> = {
  beep: { sound: beepSound, volume: 0.35 },
  ui: { sound: uiSound, volume: 0.5, feel: () => haptics.selection() },
  star: { sound: starSound, volume: 0.6, feel: () => haptics.impact('medium') },
};

export function playSign(sign: Sign, sound: boolean): void {
  const { sound: file, volume, feel } = SIGNS[sign];
  feel?.();
  if (sound && file !== undefined) audio.play(file, { volume });
}

// ---------------------------------------------------------------------------
// The sounds that go on for as long as the board does

// A sound that goes on cannot be made louder, only begun again. So each of them is heard in a few steps of
// loudness. The marks are where the next step begins.
interface Loop {
  file: number;
  marks: readonly number[];
  volumes: readonly number[];
  now: Sound | null;
  band: number;
}

export interface Loops {
  glide: Loop;
  carve: Loop;
  wind: Loop;
}

export function createLoops(): Loops {
  const loop = (file: number, marks: readonly number[], volumes: readonly number[]): Loop => ({ file, marks, volumes, now: null, band: 0 });
  return {
    // By the speed on the snow, by how hard the edge cuts, and by the speed through the air: all in metres a second.
    glide: loop(glideSound, [2, 9, 17, 25], [0, 0.1, 0.18, 0.27, 0.36]),
    carve: loop(carveSound, [4, 9, 15], [0, 0.16, 0.3, 0.44]),
    wind: loop(windSound, [12, 18, 24, 31], [0, 0.08, 0.17, 0.28, 0.42]),
  };
}

function hear(loop: Loop, strength: number): void {
  let { band } = loop;
  while (band < loop.marks.length && strength > loop.marks[band]!) band += 1;
  // It goes down again only well below a mark, so that the sound does not flutter.
  while (band > 0 && strength < loop.marks[band - 1]! * 0.8) band -= 1;
  if (band === loop.band) return;
  const before = loop.now;
  loop.now = band > 0 ? audio.play(loop.file, { loop: true, volume: loop.volumes[band]! }) : null;
  before?.stop();
  loop.band = band;
}

/** Starts and stops these sounds to fit the ride. `null`: all is quiet. */
export function hum(loops: Loops, session: Session | null): void {
  const rider = session?.rider;
  const onSnow = rider !== undefined && (rider.mode === 'ride' || rider.mode === 'stop');
  hear(loops.glide, onSnow ? rider.speed : 0);
  // A turn presses the edge into the snow, and a board that goes across scrapes.
  hear(loops.carve, onSnow ? Math.abs(rider.turn) * rider.speed * 0.62 + Math.abs(Math.sin(rider.skid)) * rider.speed * 0.8 : rider?.mode === 'fall' ? rider.speed * 0.7 : 0);
  hear(loops.wind, rider === undefined || rider.mode === 'gate' ? 0 : Math.hypot(rider.vx, rider.vy, rider.vz) + (rider.flight ? 3 : 0));
}
