/** Players made of a few rules, to find out how hard the game is, and that it can be won and lost. */
import { DO, MEN } from '../src/sim/crowd';
import type { Battle } from '../src/sim/battle';
import type { Wish } from '../src/sim/gorilla';
import { createRoll } from '../src/math/numbers';

export interface Bot {
  name: string;
  play(battle: Battle, wish: Wish, dt: number): void;
}

const rest = (wish: Wish) => {
  wish.x = wish.z = 0;
  wish.swipe = wish.slam = wish.grab = wish.charge = wish.roar = false;
};

/** Where the nearest man is, and how many are close. */
export const look = (battle: Battle): { x: number; z: number; far: number; near: number; close: number } => {
  const { gorilla, crowd } = battle;
  const out = { x: 0, z: 0, far: Infinity, near: 0, close: 0 };
  for (let i = 0; i < MEN; i += 1) {
    if (!crowd.stands(i) || crowd.doing[i] === DO.cling || crowd.doing[i] === DO.leap) continue;
    const dx = crowd.x[i]! - gorilla.x;
    const dz = crowd.z[i]! - gorilla.z;
    const far = Math.hypot(dx, dz);
    if (far < 3.2) out.close += 1;
    if (far < 5) out.near += 1;
    if (far < out.far) Object.assign(out, { x: dx / far, z: dz / far, far });
  }
  return out;
};

/** Does nothing at all. */
export const sleeper = (): Bot => ({ name: 'sleeper', play: (_, wish) => rest(wish) });

/** Somebody who plays for the first time: runs at them and presses a button now and then, mostly the big one. */
export function beginner(seed: number): Bot {
  const roll = createRoll(seed * 77 + 5);
  let wait = 1;
  let way = 0;
  let turn = 0;
  return {
    name: 'beginner',
    play(battle, wish, dt) {
      rest(wish);
      const { gorilla } = battle;
      if (gorilla.act === 'buried') {
        wait -= dt;
        if (wait < 0) {
          gorilla.tug();
          wait = 0.19 + roll() * 0.08;
        }
        return;
      }
      const seen = look(battle);
      turn -= dt;
      if (turn < 0) {
        turn = 0.5 + roll() * 0.8;
        way = Math.atan2(seen.x, seen.z) + (roll() - 0.5) * 1.2;
      }
      const go = seen.far > 1.6 ? 1 : 0.4;
      wish.x = Math.sin(way) * go;
      wish.z = Math.cos(way) * go;
      wait -= dt;
      if (wait > 0 || seen.far > 4.5) return;
      const r = roll();
      if (gorilla.anger >= 1 && r < 0.3) wish.roar = true;
      else if (gorilla.held >= 0 && r < 0.7) wish.grab = true;
      else if (r < 0.62) wish.swipe = true;
      else if (r < 0.78) wish.slam = true;
      else if (r < 0.9) wish.grab = true;
      else wish.charge = true;
      wait = 0.42 + roll() * 0.5;
    },
  };
}

/** Somebody who knows the game: uses every blow when it pays. */
export function expert(seed: number): Bot {
  const roll = createRoll(seed * 31 + 9);
  let wait = 0.5;
  return {
    name: 'expert',
    play(battle, wish, dt) {
      rest(wish);
      const { gorilla, crowd } = battle;
      wait -= dt;
      if (gorilla.act === 'buried') {
        if (wait < 0) {
          gorilla.tug();
          wait = 0.14;
        }
        return;
      }
      const seen = look(battle);
      wish.x = seen.x;
      wish.z = seen.z;
      if (wait > 0) return;
      if (gorilla.anger >= 1 && (crowd.clinging >= 3 || seen.near >= 6)) wish.roar = true;
      else if (gorilla.slamRest <= 0 && (crowd.clinging >= 4 || seen.near >= 5)) wish.slam = true;
      else if (gorilla.chargeRest <= 0 && seen.near < 3 && seen.far > 3) wish.charge = true;
      else if (gorilla.held >= 0 && seen.close < 2) wish.grab = true;
      else if (seen.far < 3.6) wish.swipe = true;
      else return;
      wait = 0.1 + roll() * 0.12;
    },
  };
}

/** Somebody who stands still and keeps the big button down. */
export function holder(): Bot {
  let wait = 0;
  return {
    name: 'holder',
    play(battle, wish, dt) {
      rest(wish);
      wish.swipe = true;
      wait -= dt;
      if (battle.gorilla.act !== 'buried' || wait > 0) return;
      wait = 0.2;
      battle.gorilla.tug();
    },
  };
}

/** Somebody who runs at them and hits the big button all the time, and nothing else. */
export function masher(seed: number): Bot {
  const roll = createRoll(seed * 13 + 3);
  let wait = 0.5;
  return {
    name: 'masher',
    play(battle, wish, dt) {
      rest(wish);
      const { gorilla } = battle;
      wait -= dt;
      if (wait > 0) {
        if (gorilla.act === 'buried') return;
      } else {
        wait = 0.17 + roll() * 0.06;
        if (gorilla.act === 'buried') gorilla.tug();
        else wish.swipe = true;
      }
      const seen = look(battle);
      wish.x = seen.x;
      wish.z = seen.z;
    },
  };
}

/** Somebody after a few games: knows what every button is for, but sees things late and does not always hit the right one. */
export function player(seed: number): Bot {
  const roll = createRoll(seed * 41 + 17);
  let wait = 0.5;
  let turn = 0;
  const seen = { x: 0, z: 1, far: 9, near: 0, close: 0 };
  return {
    name: 'player',
    play(battle, wish, dt) {
      rest(wish);
      const { gorilla, crowd } = battle;
      wait -= dt;
      turn -= dt;
      if (turn < 0) {
        turn = 0.25 + roll() * 0.25;
        Object.assign(seen, look(battle));
        const off = (roll() - 0.5) * 0.9;
        [seen.x, seen.z] = [seen.x * Math.cos(off) + seen.z * Math.sin(off), seen.z * Math.cos(off) - seen.x * Math.sin(off)];
      }
      if (gorilla.act === 'buried') {
        if (wait < 0) {
          gorilla.tug();
          wait = 0.16 + roll() * 0.05;
        }
        return;
      }
      wish.x = seen.x;
      wish.z = seen.z;
      if (wait > 0) return;
      const sharp = roll() < 0.6;
      if (sharp && gorilla.anger >= 1 && (crowd.clinging >= 3 || seen.near >= 5 || gorilla.health < 0.4)) wish.roar = true;
      else if (sharp && gorilla.slamRest <= 0 && (crowd.clinging >= 4 || seen.near >= 6)) wish.slam = true;
      else if (roll() < 0.25 && gorilla.chargeRest <= 0 && seen.far > 3) wish.charge = true;
      else if (gorilla.held >= 0 || roll() < 0.12) wish.grab = true;
      else if (seen.far < 3.8) wish.swipe = true;
      else return;
      wait = 0.2 + roll() * 0.28;
    },
  };
}
