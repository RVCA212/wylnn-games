/** What the player hears and feels. */
import { audio, haptics, type Sound } from '@wylnn/sdk';
import bounceSound from '../assets/bounce.wav';
import cheerSound from '../assets/cheer.wav';
import clapSound from '../assets/clap.wav';
import cupSound from '../assets/cup.wav';
import doneSound from '../assets/done.wav';
import driveSound from '../assets/drive.wav';
import fatSound from '../assets/fat.wav';
import greenSound from '../assets/green.wav';
import ironSound from '../assets/iron.wav';
import lipSound from '../assets/lip.wav';
import perfectSound from '../assets/perfect.wav';
import puttSound from '../assets/putt.wav';
import rainSound from '../assets/rain.wav';
import sandSound from '../assets/sand.wav';
import sighSound from '../assets/sigh.wav';
import splashSound from '../assets/splash.wav';
import swishSound from '../assets/swish.wav';
import tickSound from '../assets/tick.wav';
import topSound from '../assets/top.wav';
import treeSound from '../assets/tree.wav';
import wedgeSound from '../assets/wedge.wav';
import windSound from '../assets/wind.wav';
import type { Cue, Play } from './sim/play';

const CUES: Record<Cue, { sound: number; volume: number; feel?: () => void }> = {
  tick: { sound: tickSound, volume: 0.6, feel: () => haptics.selection() },
  top: { sound: topSound, volume: 0.7, feel: () => haptics.impact('light') },
  swish: { sound: swishSound, volume: 0.4 },
  drive: { sound: driveSound, volume: 0.95, feel: () => haptics.impact('heavy') },
  iron: { sound: ironSound, volume: 0.9, feel: () => haptics.impact('medium') },
  wedge: { sound: wedgeSound, volume: 0.85, feel: () => haptics.impact('medium') },
  putt: { sound: puttSound, volume: 0.8, feel: () => haptics.impact('light') },
  fat: { sound: fatSound, volume: 0.9, feel: () => haptics.impact('heavy') },
  perfect: { sound: perfectSound, volume: 0.5, feel: () => haptics.notify('success') },
  bounce: { sound: bounceSound, volume: 0.5 },
  green: { sound: greenSound, volume: 0.5 },
  sand: { sound: sandSound, volume: 0.6 },
  splash: { sound: splashSound, volume: 0.8, feel: () => haptics.notify('error') },
  tree: { sound: treeSound, volume: 0.7, feel: () => haptics.impact('light') },
  cup: { sound: cupSound, volume: 0.9, feel: () => haptics.notify('success') },
  lip: { sound: lipSound, volume: 0.7, feel: () => haptics.impact('light') },
  cheer: { sound: cheerSound, volume: 0.8 },
  clap: { sound: clapSound, volume: 0.7 },
  sigh: { sound: sighSound, volume: 0.6, feel: () => haptics.notify('warning') },
  done: { sound: doneSound, volume: 0.6 },
};

/** Plays what a round has to say since the last time, and forgets it. */
export function playCues(play: Play, sound: boolean): void {
  for (const cue of play.cues) {
    const entry = CUES[cue];
    if (sound) audio.play(entry.sound, { volume: entry.volume });
    entry.feel?.();
  }
  play.cues.length = 0;
}

/** The sounds that go on all the time: the wind and the rain. */
export interface Ambience {
  wind: Sound | null;
  /** How loud the wind is: 0 for none, then a place in `WIND_VOLUME`. */
  band: number;
  rain: Sound | null;
}

export function newAmbience(): Ambience {
  return { wind: null, band: 0, rain: null };
}

// A sound that goes on cannot be made louder, only begun again. So the wind is heard in a few steps of
// loudness. The marks are the speeds, in metres a second, at which the next one begins.
const WIND_MARKS = [1.6, 4.5, 7.5];
const WIND_VOLUME = [0, 0.1, 0.2, 0.32];

/** Starts and stops these sounds to fit the day. With no round, or without sound, all of them stop. */
export function hum(ambience: Ambience, play: Play | null, sound: boolean): void {
  const on = play !== null && sound;
  let band = 0;
  if (on) while (band < WIND_MARKS.length && play.wind.speed > WIND_MARKS[band]!) band += 1;
  if (band !== ambience.band) {
    ambience.wind?.stop();
    ambience.wind = band > 0 ? audio.play(windSound, { loop: true, volume: WIND_VOLUME[band]! }) : null;
    ambience.band = band;
  }
  const raining = on && play.conditions.wet > 0.3;
  if (raining !== (ambience.rain !== null)) {
    ambience.rain?.stop();
    ambience.rain = raining ? audio.play(rainSound, { loop: true, volume: 0.3 }) : null;
  }
}
