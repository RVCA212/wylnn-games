/**
 * One fight: the gorilla, the hundred men, the clock, and who wins. Nothing in here draws or makes a sound.
 */
import { createRoll, mix, smoothstep, type Roll } from '../math/numbers';
import type { ApeNotes } from './ape';
import { MEN, createCrowd, type Crowd, type CrowdStuff } from './crowd';
import { EVENT, createEvents, type Events } from './events';
import { createGorilla, type Gorilla, type Wish } from './gorilla';
import { RULES } from './rules';

export type Stage = 'wait' | 'fight' | 'won' | 'lost';

export interface Battle {
  gorilla: Gorilla;
  crowd: Crowd;
  events: Events;
  stage: Stage;
  /** How long the fight has been going on, and how long this stage. In seconds. */
  time: number;
  since: number;
  /** How fast everything goes now: 1, or less for a moment after a hard blow. */
  pace: number;
  /** Everybody to his place. */
  gather(seed: number): void;
  fight(): void;
  /** Goes on for `dt` seconds. */
  update(dt: number, wish: Wish): void;
}

export const NOTHING: Wish = { x: 0, z: 0, swipe: false, slam: false, grab: false, charge: false, roar: false };

export function createBattle(ape: ApeNotes, stuff: CrowdStuff): Battle {
  let dice = createRoll(1);
  const roll: Roll = () => dice();
  const events = createEvents();
  const crowd = createCrowd(stuff, roll, events);
  let frozen = 0;
  let slowly = 0;
  let much = 1;
  let shown = false;
  const gorilla = createGorilla(ape, crowd, roll, events, {
    freeze: (seconds) => (frozen = Math.max(frozen, seconds)),
    slow(seconds, pace) {
      slowly = seconds;
      much = pace;
    },
  });
  const landed = (man: number, speed: number) => {
    const at = man * 39;
    events.add(EVENT.land, crowd.tumble.at[at + 21]!, 0, crowd.tumble.at[at + 23]!, speed);
  };
  const change = (stage: Stage) => {
    battle.stage = stage;
    battle.since = 0;
    shown = false;
  };

  const step = (dt: number, wish: Wish) => {
    const fighting = battle.stage === 'fight';
    if (fighting) {
      battle.time += dt;
      // They get bolder with time, and when there are only few of them left.
      const bold = smoothstep(0, RULES.worst, battle.time);
      const few = 1 - smoothstep(5, 45, crowd.left);
      crowd.nerve = mix(RULES.nerve[0]!, RULES.nerve[1]!, bold) + few * 4;
      crowd.grip = mix(RULES.grip[0]!, RULES.grip[1]!, bold);
      crowd.fury = mix(RULES.fury[0]!, RULES.fury[1]!, bold);
      crowd.pause = mix(RULES.wave[0]!, RULES.wave[1]!, bold);
    }
    gorilla.safe = !fighting || gorilla.act === 'burst' || gorilla.act === 'roar';
    gorilla.step(dt, fighting ? wish : NOTHING);
    crowd.step(dt, gorilla);
    crowd.tumble.step(dt, gorilla.hulls, landed);
    gorilla.pose();
    if (!fighting) return;
    if (crowd.left <= 0) {
      change('won');
      events.add(EVENT.won, gorilla.x, 1, gorilla.z);
      slowly = 1.1;
      much = 0.3;
    } else if (gorilla.health <= 0) {
      change('lost');
      events.add(EVENT.lost, gorilla.x, 1, gorilla.z);
      if (gorilla.held >= 0) {
        crowd.letGo(gorilla.held, 0, 0.5, 0, 2);
        gorilla.held = -1;
      }
      crowd.heap = false;
      gorilla.show('fall');
      slowly = 0.9;
      much = 0.35;
    }
  };

  const battle: Battle = {
    gorilla,
    crowd,
    events,
    stage: 'wait',
    time: 0,
    since: 0,
    pace: 1,
    gather(seed) {
      dice = createRoll(seed);
      gorilla.reset();
      crowd.gather();
      change('wait');
      battle.time = 0;
      frozen = slowly = 0;
      events.read(() => {});
      gorilla.pose();
    },
    fight() {
      change('fight');
      battle.time = 0;
    },
    update(dt, wish) {
      const real = Math.min(dt, 0.05);
      battle.since += real;
      frozen -= real;
      slowly -= real;
      const pace = frozen > 0 ? 0.05 : slowly > 0 ? much : 1;
      // Into slow motion at once, out of it softly.
      battle.pace = pace < battle.pace ? pace : Math.min(pace, battle.pace + real * (frozen > -0.05 ? 20 : 2.5));
      const time = real * battle.pace;
      const times = time > 1 / 45 ? 2 : 1;
      for (let i = 0; i < times; i += 1) step(time / times, wish);
      if (battle.stage === 'won' && !shown && battle.since > 1.5) {
        shown = true;
        gorilla.show('triumph');
      }
      if (battle.stage === 'lost' && !shown && battle.since > 0.6) {
        shown = true;
        crowd.cheer();
      }
    },
  };
  return battle;
}

export const knockedOut = (battle: Battle): number => MEN - battle.crowd.left;
