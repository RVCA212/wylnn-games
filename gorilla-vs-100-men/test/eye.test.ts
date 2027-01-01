/** The eye during whole fights: it always sees him, and is never in the ground or behind the trees. */
import { expect, it } from 'vitest';
import { createEye, type View } from '../src/sim/eye';
import { holder, player, type Bot } from './bots';
import { FRAME, byBot, freshBattle, play } from './stuff';

/** Where a place is in the picture: from -1 at the left and lower edge to 1 at the right and upper one, and how far in front of the eye. */
const seen = (view: View, aspect: number, x: number, y: number, z: number): { x: number; y: number; far: number } => {
  const way = [view.atX - view.x, view.atY - view.y, view.atZ - view.z] as const;
  const long = Math.hypot(...way);
  const [fx, fy, fz] = way.map((value) => value / long) as [number, number, number];
  const flat = Math.hypot(fx, fz);
  // To the right of somebody who looks along z is minus x.
  const [rx, rz] = [-fz / flat, fx / flat];
  const [ux, uy, uz] = [-fy * (fx / flat), flat, -fy * (fz / flat)];
  const [dx, dy, dz] = [x - view.x, y - view.y, z - view.z];
  const far = dx * fx + dy * fy + dz * fz;
  const tan = Math.tan((view.fov * Math.PI) / 360);
  return { x: (dx * rx + dz * rz) / (far * tan * aspect), y: (dx * ux + dy * uy + dz * uz) / (far * tan), far };
};

const watch = (bot: Bot, seed: number, aspect: number, thumb = false) => {
  const battle = freshBattle(seed);
  const eye = createEye();
  eye.cut(battle, aspect);
  battle.fight();
  let [jump, away] = [0, 0];
  let before = { ...eye.view };
  play(battle, byBot(battle, bot), () => battle.stage !== 'fight' && battle.since > 5, () => {
    battle.events.read((kind, x, y, z, much) => eye.happen(kind, x, y, z, much));
    if (thumb) eye.turn(Math.sin(battle.time * 2) * 0.05);
    eye.step(battle, FRAME, aspect);
    const { view } = eye;
    expect(Object.values(view).every(Number.isFinite)).toBe(true);
    expect(view.y).toBeGreaterThan(0.6);
    expect(view.y).toBeLessThan(9);
    away = Math.max(away, Math.hypot(view.x, view.z));
    expect(view.fov).toBeGreaterThan(30);
    expect(view.fov).toBeLessThan(95);
    const him = seen(view, aspect, battle.gorilla.x, 1.1 + battle.gorilla.y, battle.gorilla.z);
    expect(him.far).toBeGreaterThan(1.8);
    expect(Math.abs(him.x)).toBeLessThan(0.75);
    expect(Math.abs(him.y)).toBeLessThan(0.8);
    jump = Math.max(jump, Math.hypot(view.x - before.x, view.y - before.y, view.z - before.z));
    before = { ...view };
  });
  return { jump, away, stage: battle.stage };
};

it.each([1.33, 1.78, 2.16])('sees him during a whole fight on a screen %f times as wide as high', (aspect) => {
  const { jump, away, stage } = watch(player(3), 3, aspect);
  expect(stage).toBe('won');
  // The first bushes stand at 27 metres.
  expect(away).toBeLessThan(27.5);
  // It may fly round him, but not jump.
  expect(jump).toBeLessThan(0.95);
});

it('sees him too when a finger turns the picture, and when he loses', () => {
  expect(watch(player(7), 7, 1.78, true).away).toBeLessThan(27.5);
  expect(watch(holder(), 2, 2.16).stage).toBe('lost');
});

it('makes room for the words on the title', () => {
  for (const aspect of [1.33, 1.78, 2.16]) {
    const battle = freshBattle(1);
    const eye = createEye();
    eye.beside = true;
    eye.cut(battle, aspect);
    for (let time = 0; time < 12; time += FRAME) {
      eye.step(battle, FRAME, aspect);
      if (time < 2) continue;
      const him = seen(eye.view, aspect, battle.gorilla.x, 1.2, battle.gorilla.z);
      expect(him.x).toBeGreaterThan(0.15);
      expect(him.x).toBeLessThan(0.75);
    }
  }
});
