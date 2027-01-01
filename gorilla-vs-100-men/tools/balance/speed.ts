/** How long one step of the fight takes. See ../speed.mjs. */
import { player } from '../../test/bots';
import { freshBattle } from '../../test/stuff';
import { createEye } from '../../src/sim/eye';
import { MEN } from '../../src/sim/crowd';

const battle = freshBattle(3);
const eye = createEye();
const bot = player(3);
const wish = { x: 0, z: 0, swipe: false, slam: false, grab: false, charge: false, roar: false };
// As large as the lists in src/render/men.ts.
const state = new Float32Array(MEN * 16);
const loose = new Float32Array(MEN * 48 * 4);
battle.fight();
const steps: number[] = [];
const pictures: number[] = [];
const until = Number(process.env.SECONDS ?? 40);
while (battle.stage === 'fight' && battle.time < until) {
  bot.play(battle, wish, 1 / 60);
  const a = performance.now();
  battle.update(1 / 60, wish);
  eye.step(battle, 1 / 60, 2.16);
  const b = performance.now();
  battle.crowd.draw(state, loose);
  const c = performance.now();
  battle.events.read(() => {});
  steps.push(b - a);
  pictures.push(c - b);
}
const tell = (name: string, all: number[]): void => {
  all.sort((x, y) => x - y);
  const at = (part: number): string => all[Math.min(all.length - 1, Math.floor(all.length * part))]!.toFixed(2);
  console.log(`${name.padEnd(9)} mean ${(all.reduce((sum, one) => sum + one, 0) / all.length).toFixed(2)} ms, half ${at(0.5)}, 90 % ${at(0.9)}, 99 % ${at(0.99)}, most ${at(1)}`);
};
tell('step', steps);
tell('draw', pictures);
