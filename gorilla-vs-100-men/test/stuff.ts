/** The files of the game for the tests, and a few ways to play it. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ApeNotes } from '../src/sim/ape';
import { NOTHING, createBattle, type Battle } from '../src/sim/battle';
import { MEN, type MoveBook } from '../src/sim/crowd';
import type { Wish } from '../src/sim/gorilla';
import type { ManBoneEnds } from '../src/sim/tumble';
import { unpackNumbers } from '../src/world/pack';
import type { Bot } from './bots';

export const asset = (name: string): ArrayBuffer => {
  const file = readFileSync(join(import.meta.dirname, '../assets', name));
  return file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer;
};
const ape = unpackNumbers<ApeNotes>(asset('gorilla.glb'));
const men = unpackNumbers<{ bones: ManBoneEnds[] }>(asset('men.glb'));
const moves = unpackNumbers<MoveBook>(asset('moves.glb'));
export const apeNotes = ape.notes;
export const book = moves.notes;

export const freshBattle = (seed = 1): Battle => {
  const battle = createBattle(ape.notes, { bones: men.notes.bones, moves: moves.notes, joints: moves.whole<Int16Array>('joints') });
  battle.gather(seed);
  return battle;
};

export const FRAME = 1 / 60;
export const wished = (some: Partial<Wish> = {}): Wish => ({ ...NOTHING, ...some });

/** Lets time go on. `thumbs` says what the player wants in each picture, and `each` looks at the result. */
export function play(battle: Battle, thumbs: Wish | ((wish: Wish) => void), until: number | (() => boolean), each: () => void = () => {}): void {
  const wish = wished();
  for (let time = 0; typeof until === 'number' ? time < until : !until() && time < 400; time += FRAME) {
    if (typeof thumbs === 'function') thumbs(wish);
    battle.update(FRAME, typeof thumbs === 'function' ? wish : thumbs);
    each();
    battle.events.read(() => {});
  }
}
export const byBot = (battle: Battle, bot: Bot) => (wish: Wish): void => bot.play(battle, wish, FRAME);

/** A fight where he looks along z in the middle, these men stand where one puts them, seen from him, and all others are far away. */
export function arena(places: readonly (readonly [beside: number, ahead: number])[], seed = 1): Battle {
  const battle = freshBattle(seed);
  const { crowd, gorilla } = battle;
  gorilla.x = gorilla.z = gorilla.yaw = 0;
  for (let i = 0; i < MEN; i += 1) {
    const place = places[i];
    const angle = (i / MEN) * Math.PI * 2;
    [crowd.x[i], crowd.z[i]] = place ? [place[0], place[1]] : [Math.sin(angle) * 21, Math.cos(angle) * 21];
    crowd.life[i] = 1;
  }
  battle.fight();
  return battle;
}
