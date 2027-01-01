/** What the glass over the picture shows: numbers that follow the fight softly, words that come and go, and hints for the first fights. */
import { clamp, follow } from '../math/numbers';
import type { Battle } from '../sim/battle';
import { MEN } from '../sim/crowd';
import { EVENT } from '../sim/events';
import type { ButtonName } from './pads';

export interface Banner {
  text: string;
  /** Seconds since it came, and how many it stays. */
  time: number;
  long: number;
  tone: 'cream' | 'orange' | 'red';
  /** In the middle, or below him where it does not hide his face, or there and large between two lines of gold. */
  where: 'middle' | 'low' | 'end';
}

/** The hints, one after the other. Each stays until the player has done it `times` times. */
const LESSONS: readonly { text: string; done: number; times: number; button?: ButtonName }[] = [
  { text: 'Drag the stick to run', done: -1, times: 1 },
  { text: 'Swipe them off their feet. Hold it to keep going', done: EVENT.swing, times: 4, button: 'swipe' },
  { text: 'Slam the ground when many are close', done: EVENT.slam, times: 1, button: 'slam' },
  { text: 'Grab a man, then throw him at the others', done: EVENT.hurl, times: 1, button: 'grab' },
  { text: 'Charge right through them', done: EVENT.charge, times: 1, button: 'charge' },
];
const ROAR_LESSON = { text: 'Roar! It scares them, heals you and makes you wild', button: 'roar' as const };

export interface Hud {
  /** How full the bar of the gorilla is, and where the white piece behind it still is. */
  health: number;
  late: number;
  /** The same for the men, as a number from 0 to 100. */
  men: number;
  menLate: number;
  /** 1 right after a man went out, and then down to 0. */
  flash: number;
  /** How many went out in a row, and for how long that is still shown. */
  row: number;
  rowFor: number;
  /** Red at the edges of the picture. */
  hurt: number;
  /** How far the prompt of the pile-on is there, and how hard it was hit just now. */
  prompt: number;
  hit: number;
  free: number;
  banner: Banner | null;
  /** The glass fades in for the fight and out after it. */
  shown: number;
  lesson: number;
  done: number;
  hint: { text: string; button: ButtonName | null; time: number } | null;
  /** He has seen the hint for the roar. */
  roared: boolean;
  time: number;
}

export function createHud(): Hud {
  return { health: 1, late: 1, men: MEN, menLate: MEN, flash: 0, row: 0, rowFor: 0, hurt: 0, prompt: 0, hit: 0, free: 0, banner: null, shown: 0, lesson: LESSONS.length, done: 0, hint: null, roared: true, time: 0 };
}

/** A new fight. `teach`: with hints. */
export function resetHud(hud: Hud, teach: boolean): void {
  const { shown } = hud;
  Object.assign(hud, createHud(), { shown, lesson: teach ? 0 : LESSONS.length, roared: !teach });
}

export function say(hud: Hud, text: string, long: number, tone: Banner['tone'] = 'cream', where: Banner['where'] = 'middle'): void {
  hud.banner = { text, time: 0, long, tone, where };
}

/** Something happened in the fight, see sim/events.ts. */
export function tellHud(hud: Hud, kind: number, much: number): void {
  if (kind === EVENT.out) {
    hud.flash = 1;
    hud.row = hud.rowFor > 0 ? hud.row + 1 : 1;
    hud.rowFor = 1.3;
  } else if (kind === EVENT.punch) hud.hurt = Math.min(1, hud.hurt + 0.05 + much * 4);
  else if (kind === EVENT.tug) hud.hit = 1;
  const lesson = LESSONS[hud.lesson];
  if (lesson && lesson.done === kind) {
    hud.done += 1;
    if (hud.done >= lesson.times) nextLesson(hud);
  }
}

function nextLesson(hud: Hud): void {
  hud.lesson += 1;
  hud.done = 0;
  hud.hint = null;
}

export function stepHud(hud: Hud, battle: Battle, dt: number): void {
  const { gorilla, crowd } = battle;
  hud.time += dt;
  const fighting = battle.stage === 'fight';
  hud.shown += ((battle.stage === 'wait' || (battle.stage !== 'fight' && battle.since > 1.2) ? 0 : 1) - hud.shown) * follow(7, dt);
  hud.health += (gorilla.health - hud.health) * follow(18, dt);
  hud.late = Math.max(hud.health, hud.late - dt * clamp((hud.late - hud.health) * 1.6, 0.06, 0.5));
  hud.men = crowd.left;
  hud.menLate = Math.max(crowd.left, hud.menLate - dt * Math.max(6, (hud.menLate - crowd.left) * 3.2));
  hud.flash = Math.max(0, hud.flash - dt * 2.4);
  hud.rowFor = Math.max(0, hud.rowFor - dt);
  hud.hurt = Math.max(0, hud.hurt - dt * 1.1);
  hud.hit = Math.max(0, hud.hit - dt * 6);
  hud.free += (clamp(gorilla.act === 'buried' ? gorilla.free : 0) - hud.free) * follow(20, dt);
  hud.prompt += ((gorilla.act === 'buried' ? 1 : 0) - hud.prompt) * follow(gorilla.act === 'buried' ? 10 : 16, dt);
  if (hud.banner) {
    hud.banner.time += dt;
    if (hud.banner.time > hud.banner.long) hud.banner = null;
  }
  // ---- Hints
  if (!fighting || battle.time < 1.4 || gorilla.act === 'buried') {
    hud.hint = null;
    return;
  }
  const lesson = LESSONS[hud.lesson];
  if (lesson && lesson.done === -1 && gorilla.speed > 3) nextLesson(hud);
  const ready = gorilla.anger >= 1;
  if (!hud.roared && gorilla.rage > 0) {
    hud.roared = true;
    hud.hint = null;
  }
  const next = ready && !hud.roared ? ROAR_LESSON : lesson;
  if (!next) hud.hint = null;
  else if (hud.hint?.text !== next.text) hud.hint = { text: next.text, button: next.button ?? null, time: 0 };
  if (hud.hint) hud.hint.time += dt;
}
