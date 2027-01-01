/** One fight of a bot with the real rules. See ../balance.mjs. */
import { parentPort } from 'node:worker_threads';
import { RULES } from '../../src/sim/rules';
import * as bots from '../../test/bots';
import { freshBattle } from '../../test/stuff';

type Numbers = { [key: string]: number | number[] | Numbers };
const own = structuredClone(RULES) as unknown as Numbers;
const change = (into: Numbers, from: Numbers): void => {
  for (const [key, value] of Object.entries(from)) {
    if (!(key in into)) throw new Error(`no rule ${key}`);
    if (typeof value === 'object' && !Array.isArray(value)) change(into[key] as Numbers, value);
    else into[key] = value;
  }
};
/** At these times, in seconds, one wants to know how many men are left and how well the gorilla is. */
const MARKS = [15, 30, 45, 60, 75, 90, 105, 120];

const FRAME = 1 / Number(process.env.FPS ?? 60);

parentPort!.on('message', ({ rules, name, seed }: { rules: Numbers; name: keyof typeof bots; seed: number }) => {
  change(RULES as unknown as Numbers, structuredClone(own));
  change(RULES as unknown as Numbers, rules);
  const battle = freshBattle(seed);
  const bot = (bots[name] as (seed: number) => bots.Bot)(seed);
  battle.fight();
  const wish = { x: 0, z: 0, swipe: false, slam: false, grab: false, charge: false, roar: false };
  const out = { won: 0, time: 0, out: 0, health: 0, heaps: 0, roars: 0, first: 0, marks: [] as number[] };
  let was = '';
  while (battle.stage === 'fight' && battle.time < 400) {
    bot.play(battle, wish, FRAME);
    battle.update(FRAME, wish);
    battle.events.read(() => {});
    if (battle.gorilla.act !== was) {
      was = battle.gorilla.act;
      if (was === 'buried') {
        out.heaps += 1;
        out.first ||= battle.time;
      }
      if (was === 'roar') out.roars += 1;
    }
    if (battle.time > MARKS[out.marks.length / 2]!) out.marks.push(battle.crowd.left, battle.gorilla.health);
  }
  out.won = battle.stage === 'won' ? 1 : 0;
  out.time = battle.time;
  out.out = 100 - battle.crowd.left;
  out.health = battle.gorilla.health;
  parentPort!.postMessage(out);
});
