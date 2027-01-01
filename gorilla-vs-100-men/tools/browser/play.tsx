/** The whole game in the browser, with keys in place of thumbs. */
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import * as THREE from 'three/webgpu';
import * as bots from '../../test/bots';
import type { Battle } from '../../src/sim/battle';
import './chip';
import { installClock } from './clock';
import { installHost, isPaused, setPaused } from './host';
import { installKeys } from './keys';
import { softly } from './soft';

const clock = installClock();
installHost((component) => createRoot(document.getElementById('root')!).render(createElement(component)));
/** Lets a player of test/bots.ts play instead of the thumbs. */
const auto = (name: 'player' | 'expert' | 'beginner' | 'masher', seed = 1): void => {
  const { battle } = globalThis as unknown as { battle: Battle };
  const bot = bots[name](seed);
  const { update } = battle;
  battle.update = (dt, wish) => {
    if (battle.stage === 'fight') bot.play(battle, wish, dt);
    return update(dt, wish);
  };
};
/** `blind`: nothing is drawn, for a script that wants to get through a fight fast. */
const dev = {
  auto,
  clock,
  setPaused,
  blind: false,
  show: () => softly?.show(),
  /** What the last picture is made of: each thing that was drawn, and how long it took the script. */
  calls() {
    const names = new Map<string, [count: number, ms: number]>();
    const proto = THREE.WebGPURenderer.prototype as unknown as { renderObject(...all: unknown[]): void };
    const { renderObject } = proto;
    const real = (globalThis as unknown as { realNow(): number }).realNow;
    proto.renderObject = function (...all) {
      const a = real();
      renderObject.apply(this, all);
      const object = all[0] as THREE.Object3D;
      const name = object.name || object.parent?.name || object.type;
      const list = names.get(name) ?? names.set(name, [0, 0]).get(name)!;
      list[0] += 1;
      list[1] += real() - a;
    };
    dev.blind = false;
    const from = real();
    for (let i = 0; i < 20; i += 1) clock?.step(1000 / 60);
    const long = real() - from;
    proto.renderObject = renderObject;
    return `${(long / 20).toFixed(1)} ms a picture: ${[...names].sort((a, b) => b[1][1] - a[1][1]).map(([name, [count, ms]]) => `${name} ${(count / 20).toFixed(1)}x ${(ms / 20).toFixed(2)} ms`).join(', ')}`;
  },
};
Object.assign(globalThis, { dev });
const { render } = THREE.WebGPURenderer.prototype;
THREE.WebGPURenderer.prototype.render = function (...all) {
  return dev.blind ? undefined : render.apply(this, all);
};
installKeys();
addEventListener('keydown', (event) => {
  if (event.key === 'p' || event.key === 'Escape') setPaused(!isPaused());
});
document.addEventListener('visibilitychange', () => document.hidden && setPaused(true));
addEventListener('contextmenu', (event) => event.preventDefault());

// Only now, because the SDK asks for its host as soon as the game registers itself.
void import('../../src/index');
