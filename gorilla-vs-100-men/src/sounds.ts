/** What the player hears and feels. */
import { audio, haptics, type Sound } from '@wylnn/sdk';
import burstSound from '../assets/sounds/burst.wav';
import cheerSound from '../assets/sounds/cheer.wav';
import chestSound from '../assets/sounds/chest.wav';
import crowdSound from '../assets/sounds/crowd.wav';
import drumsSound from '../assets/sounds/drums.wav';
import effort1Sound from '../assets/sounds/effort1.wav';
import effort2Sound from '../assets/sounds/effort2.wav';
import effort3Sound from '../assets/sounds/effort3.wav';
import endSound from '../assets/sounds/end.wav';
import fightSound from '../assets/sounds/fight.wav';
import grabSound from '../assets/sounds/grab.wav';
import heapSound from '../assets/sounds/heap.wav';
import hit1Sound from '../assets/sounds/hit1.wav';
import hit2Sound from '../assets/sounds/hit2.wav';
import hit3Sound from '../assets/sounds/hit3.wav';
import hit4Sound from '../assets/sounds/hit4.wav';
import jungleSound from '../assets/sounds/jungle.wav';
import oof1Sound from '../assets/sounds/oof1.wav';
import oof2Sound from '../assets/sounds/oof2.wav';
import oof3Sound from '../assets/sounds/oof3.wav';
import oof4Sound from '../assets/sounds/oof4.wav';
import oof5Sound from '../assets/sounds/oof5.wav';
import punch1Sound from '../assets/sounds/punch1.wav';
import punch2Sound from '../assets/sounds/punch2.wav';
import punch3Sound from '../assets/sounds/punch3.wav';
import readySound from '../assets/sounds/ready.wav';
import roarSound from '../assets/sounds/roar.wav';
import scream1Sound from '../assets/sounds/scream1.wav';
import scream2Sound from '../assets/sounds/scream2.wav';
import scream3Sound from '../assets/sounds/scream3.wav';
import scream4Sound from '../assets/sounds/scream4.wav';
import scream5Sound from '../assets/sounds/scream5.wav';
import scream6Sound from '../assets/sounds/scream6.wav';
import slamSound from '../assets/sounds/slam.wav';
import snarl1Sound from '../assets/sounds/snarl1.wav';
import snarl2Sound from '../assets/sounds/snarl2.wav';
import snarl3Sound from '../assets/sounds/snarl3.wav';
import swing1Sound from '../assets/sounds/swing1.wav';
import swing2Sound from '../assets/sounds/swing2.wav';
import swing3Sound from '../assets/sounds/swing3.wav';
import thud1Sound from '../assets/sounds/thud1.wav';
import thud2Sound from '../assets/sounds/thud2.wav';
import thud3Sound from '../assets/sounds/thud3.wav';
import tugSound from '../assets/sounds/tug.wav';
import uiSound from '../assets/sounds/ui.wav';
import type { Battle } from './sim/battle';
import { EVENT } from './sim/events';

/** One kind of sound. A few recordings of it take turns, so that no blow sounds like the last one. */
interface Kind {
  files: readonly number[];
  volume: number;
  /** Seconds until the next one of this kind: a hundred men at once would only be noise, and the phone plays twelve sounds at most. */
  gap: number;
  last: number;
  turn: number;
}
const kind = (volume: number, gap: number, ...files: number[]): Kind => ({ files, volume, gap, last: -9, turn: 0 });

export interface Sounds {
  /** Something happened in the fight, see sim/events.ts. `far`: how far from the eye, in metres. */
  happen(event: number, much: number, far: number): void;
  /** Once a picture, for the sounds that go on. `null`: no fight, only the jungle. */
  step(battle: Battle | null, dt: number): void;
  sign(name: 'ui' | 'fight' | 'ready' | 'end'): void;
  /** Turns the sound on or off. */
  turn(on: boolean): void;
  /** Stops all that goes on. */
  quiet(): void;
}

// A sound that goes on cannot be made louder, only begun again. So the crowd is heard in a few steps of loudness.
// The marks are where the next step begins.
interface Loop {
  file: number;
  marks: readonly number[];
  volumes: readonly number[];
  now: Sound | null;
  step: number;
}
const loop = (file: number, marks: readonly number[], volumes: readonly number[]): Loop => ({ file, marks, volumes, now: null, step: 0 });

export function createSounds(on: boolean): Sounds {
  let time = 0;
  let felt = -9;
  const kinds = {
    swing: kind(0.5, 0.12, swing1Sound, swing2Sound, swing3Sound),
    effort: kind(0.34, 0.5, effort1Sound, effort2Sound, effort3Sound),
    hit: kind(0.8, 0.055, hit1Sound, hit2Sound, hit3Sound, hit4Sound),
    scream: kind(0.5, 0.2, scream1Sound, scream4Sound, scream2Sound, scream5Sound, scream3Sound, scream6Sound),
    oof: kind(0.5, 0.17, oof1Sound, oof3Sound, oof2Sound, oof5Sound, oof4Sound),
    thud: kind(0.42, 0.09, thud1Sound, thud2Sound, thud3Sound),
    punch: kind(0.34, 0.11, punch1Sound, punch2Sound, punch3Sound),
    snarl: kind(0.66, 0.9, snarl1Sound, snarl2Sound, snarl3Sound),
    slam: kind(1, 0.2, slamSound),
    grab: kind(0.7, 0.1, grabSound),
    chest: kind(0.8, 1, chestSound),
    roar: kind(1, 1, roarSound),
    burst: kind(1, 0.5, burstSound),
    heap: kind(0.85, 1, heapSound),
    tug: kind(0.6, 0.05, tugSound),
    cheer: kind(0.9, 1, cheerSound),
    ui: kind(0.6, 0, uiSound),
    fight: kind(0.9, 0, fightSound),
    ready: kind(0.7, 0, readySound),
    end: kind(0.8, 0, endSound),
  };
  const loops = {
    jungle: loop(jungleSound, [0.5], [0, 0.42]),
    drums: loop(drumsSound, [0.5], [0, 0.46]),
    // By how many men are near him.
    crowd: loop(crowdSound, [5, 16, 30], [0, 0.14, 0.26, 0.4]),
  };
  const play = (name: keyof typeof kinds, loud = 1): void => {
    const one = kinds[name];
    if (!on || time - one.last < one.gap) return;
    one.last = time;
    one.turn = (one.turn + 1 + (one.files.length > 2 && Math.random() < 0.4 ? 1 : 0)) % one.files.length;
    const volume = Math.min(1, one.volume * loud);
    if (volume > 0.03) audio.play(one.files[one.turn]!, { volume });
  };
  const hear = (one: Loop, strength: number): void => {
    let { step } = one;
    while (step < one.marks.length && strength > one.marks[step]!) step += 1;
    // It goes down again only well below a mark, so that the sound does not flutter.
    while (step > 0 && strength < one.marks[step - 1]! * 0.6) step -= 1;
    if (step === one.step) return;
    const before = one.now;
    one.now = step > 0 ? audio.play(one.file, { loop: true, volume: one.volumes[step]! }) : null;
    before?.stop();
    one.step = step;
  };
  const feel = (how: 'light' | 'medium' | 'heavy', gap: number): void => {
    if (time - felt < gap) return;
    felt = time;
    haptics.impact(how);
  };
  const quiet = (): void => {
    for (const one of Object.values(loops)) hear(one, 0);
  };
  return {
    happen(event, much, far) {
      const near = 1 / (1 + Math.max(0, far - 7) * 0.07);
      switch (event) {
        case EVENT.swing:
          play('swing');
          play('effort');
          break;
        case EVENT.hit:
          feel('light', 0.09);
          play('hit', near * (0.6 + 0.4 * Math.min(1, much)));
          break;
        case EVENT.out:
          play(Math.random() < 0.5 ? 'scream' : 'oof', near);
          break;
        case EVENT.cry:
          play('oof', near);
          break;
        case EVENT.land:
          play('thud', near * Math.min(1, 0.3 + much));
          break;
        case EVENT.punch:
          feel('light', 0.3);
          play('punch');
          break;
        case EVENT.slam:
          felt = -9;
          feel('heavy', 0);
          play('slam');
          break;
        case EVENT.grab:
          feel('medium', 0);
          play('grab');
          play('scream', 0.8);
          break;
        case EVENT.hurl:
          feel('medium', 0);
          play('swing', 1.5);
          play('snarl', 0.7);
          play('scream');
          break;
        case EVENT.charge:
          feel('medium', 0);
          play('snarl');
          break;
        case EVENT.beat:
          play('chest');
          break;
        case EVENT.roar:
          haptics.notify('success');
          play('roar');
          break;
        case EVENT.heap:
          haptics.notify('warning');
          play('heap');
          break;
        case EVENT.tug:
          feel('medium', 0);
          play('tug');
          break;
        case EVENT.burst:
          felt = -9;
          feel('heavy', 0);
          play('burst');
          play('roar', 0.9);
          break;
        case EVENT.won:
          haptics.notify('success');
          break;
        case EVENT.lost:
          haptics.notify('error');
          play('snarl', 0.8);
          play('cheer');
          break;
        default:
      }
    },
    step(battle, dt) {
      time += dt;
      const fighting = battle?.stage === 'fight';
      hear(loops.jungle, on ? 1 : 0);
      hear(loops.drums, on && fighting ? 1 : 0);
      hear(loops.crowd, on && fighting ? battle.crowd.near : 0);
    },
    sign(name) {
      if (name === 'ui') haptics.selection();
      play(name);
    },
    turn(next) {
      on = next;
      if (!on) audio.stopAll();
      quiet();
    },
    quiet,
  };
}
