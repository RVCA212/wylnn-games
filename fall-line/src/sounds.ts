/** What the player hears and feels. */
import { audio, haptics, type Sound } from '@wylnn/sdk';
import brushSound from '../assets/sounds/brush.wav';
import carveSound from '../assets/sounds/carve.wav';
import closeSound from '../assets/sounds/close.wav';
import crowdSound from '../assets/sounds/crowd.wav';
import fallSound from '../assets/sounds/fall.wav';
import finishSound from '../assets/sounds/finish.wav';
import glideSound from '../assets/sounds/glide.wav';
import goSound from '../assets/sounds/go.wav';
import goodSound from '../assets/sounds/good.wav';
import heavySound from '../assets/sounds/heavy.wav';
import landSound from '../assets/sounds/land.wav';
import medalSound from '../assets/sounds/medal.wav';
import perfectSound from '../assets/sounds/perfect.wav';
import popSound from '../assets/sounds/pop.wav';
import rushSound from '../assets/sounds/rush.wav';
import treeSound from '../assets/sounds/tree.wav';
import uiSound from '../assets/sounds/ui.wav';
import windSound from '../assets/sounds/wind.wav';
import type { Racer } from './sim/racer';
import type { Cue } from './sim/session';

type Entry = readonly [file: number, volume: number];

/** Plays what has just happened. */
export function playCue(cue: Cue, sound: boolean): void {
  const play = (...entries: Entry[]): void => {
    if (sound) for (const [file, volume] of entries) audio.play(file, { volume });
  };
  switch (cue.kind) {
    case 'go':
      haptics.impact('medium');
      play([goSound, 0.7]);
      break;
    case 'pop':
      haptics.impact('light');
      play([popSound, 0.45 + 0.3 * cue.power]);
      break;
    case 'land': {
      const { quality, hit, cost } = cue.landing;
      if (quality === 'missed' || quality === 'early') {
        haptics.notify('warning');
        play([heavySound, 0.85]);
      } else {
        haptics.impact(hit > 5 ? 'medium' : 'light');
        play([landSound, Math.min(0.8, 0.2 + hit * 0.09)]);
        if (quality === 'perfect') play([perfectSound, 0.4]);
        else if (quality === 'good') play([goodSound, 0.34]);
        // New speed is heard as wind.
        if (cost < -1) play([rushSound, Math.min(0.8, 0.25 - cost * 0.07)]);
      }
      break;
    }
    case 'fall':
      haptics.notify('error');
      play([fallSound, 0.85]);
      if (cue.why !== 'landing') play([treeSound, 0.8]);
      break;
    case 'graze':
      haptics.notify('warning');
      play([cue.why === 'tree' ? brushSound : heavySound, 0.85]);
      break;
    case 'close':
      haptics.impact('light');
      play([closeSound, 0.6]);
      break;
    case 'net':
      haptics.impact('medium');
      play([landSound, 0.5]);
      break;
    case 'finish':
      haptics.notify('success');
      play([finishSound, 0.75]);
      break;
    case 'up':
  }
}

export function playSign(sign: 'ui' | 'medal', sound: boolean): void {
  if (sign === 'ui') haptics.selection();
  else haptics.impact('medium');
  if (sound) audio.play(sign === 'ui' ? uiSound : medalSound, { volume: sign === 'ui' ? 0.5 : 0.6 });
}

// ---------------------------------------------------------------------------
// The sounds that go on for as long as the skis do

// A sound that goes on cannot be made louder, only begun again. So each of them is heard in a few steps of
// loudness. The marks are where the next step begins.
interface Loop {
  file: number;
  marks: readonly number[];
  volumes: readonly number[];
  now: Sound | null;
  band: number;
}

export type Loops = Record<'glide' | 'carve' | 'wind' | 'crowd', Loop>;

export function createLoops(): Loops {
  const loop = (file: number, marks: readonly number[], volumes: readonly number[]): Loop => ({ file, marks, volumes, now: null, band: 0 });
  return {
    // By the speed on the snow, by how hard the edges cut, and by the speed through the air: all in metres a second.
    glide: loop(glideSound, [2, 10, 20, 30], [0, 0.12, 0.22, 0.32, 0.42]),
    carve: loop(carveSound, [4, 9, 15], [0, 0.16, 0.3, 0.44]),
    wind: loop(windSound, [10, 18, 25, 31, 37], [0, 0.1, 0.2, 0.34, 0.5, 0.68]),
    // By how close the finish is, from 0 to 1.
    crowd: loop(crowdSound, [0.08, 0.35, 0.7], [0, 0.1, 0.22, 0.38]),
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

/** Starts and stops these sounds to fit the ride. `loud` is how near the people are, 0 to 1. Without a racer all is quiet. */
export function hum(loops: Loops, racer: Racer | null, loud = 0): void {
  const onSnow = racer !== null && (racer.mode === 'ride' || racer.mode === 'stop');
  hear(loops.glide, onSnow ? racer.speed : 0);
  // A turn presses the edges into the snow, and skis that stand across the way scrape over it.
  hear(loops.carve, onSnow ? Math.abs(racer.turn) * racer.speed * 0.6 + racer.skid * racer.speed * 0.55 : racer?.mode === 'fall' ? racer.speed * 0.7 : 0);
  hear(loops.wind, racer === null || racer.mode === 'gate' ? 0 : Math.hypot(racer.vx, racer.vy, racer.vz) + (racer.flight ? 3 : 0));
  hear(loops.crowd, racer === null ? 0 : loud);
}
