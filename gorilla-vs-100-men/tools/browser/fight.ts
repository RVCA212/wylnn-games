/** The real fight with a bot as the player, at any moment, through the eye of the game. */
import * as THREE from 'three/webgpu';
import { createScene, readFiles, type Scene } from '../../src/render/scene';
import { createBattle, type Battle } from '../../src/sim/battle';
import { createEye, type Eye } from '../../src/sim/eye';
import { beginner, expert, masher, player, sleeper, type Bot } from '../../test/bots';
import type { Room } from './studio';

let made: Scene;
let battle: Battle;
let bot: Bot;
let eye: Eye;
let now = '';
let found = '';
let since = 0;
const wish = { x: 0, z: 0, swipe: false, slam: false, grab: false, charge: false, roar: false };
const BOTS: Record<string, (seed: number) => Bot> = { beginner, expert, masher, player, sleeper };

/**
 * Options: `t` seconds since the start, `who` plays, `seed`. `act=slam` is pressed at `at` seconds. `wait=1`: before it starts.
 * `find=buried`: the first time that he does this after `t` seconds, and then `after` seconds more. `health`, `anger`: how it stands at the start. `own=1`: the camera of the studio, which goes along with the gorilla and turns with him.
 * `only=him`: nobody and nothing else, in front of green, to cut him out. `only=place`: everything but him.
 */
export async function show(room: Room, options: Record<string, number | string>): Promise<void> {
  if (!made) {
    const files = await readFiles();
    made = await createScene(files);
    battle = createBattle(files.ape.notes, { bones: files.men.notes.bones, moves: files.moves.notes, joints: files.moves.whole<Int16Array>('joints') });
    eye = createEye();
    room.scene.add(made.scene);
    Object.assign(globalThis, { battle });
  }
  const { t = 5, who = 'expert', seed = 1, act, at = 1, wait, around = 0, find, after = 0 } = options as { t?: number; who?: string; seed?: number; act?: string; at?: number; wait?: number; around?: number; find?: string; after?: number };
  const aspect = Number(options.width ?? 640) / Number(options.height ?? 360);
  const key = `${who} ${seed} ${act} ${at} ${wait} ${aspect} ${around} ${options.health} ${options.anger} ${find}`;
  const clock = () => (battle.stage === 'wait' ? battle.since : battle.stage === 'fight' ? battle.time : battle.time + battle.since);
  if (key !== now || (find ? since > after : clock() > Number(t))) {
    now = key;
    found = '';
    since = 0;
    battle.gather(Number(seed));
    made.clear();
    eye.cut(battle, aspect);
    if (!wait) battle.fight();
    if (options.health) battle.gorilla.health = Number(options.health);
    if (options.anger) battle.gorilla.anger = Number(options.anger);
    bot = BOTS[who]!(Number(seed));
  }
  const dt = 1 / 60;
  let pressed = false;
  const frame = () => {
    bot.play(battle, wish, dt);
    if (act && !pressed && battle.time > Number(at)) {
      pressed = true;
      (wish as Record<string, unknown>)[act] = battle.time < Number(at) + 0.05;
    }
    if (around && battle.time < 1) eye.turn(Number(around) * dt);
    battle.update(dt, wish);
    battle.events.read((kind, x, y, z, much) => {
      made.happen(kind, x, y, z, much);
      eye.happen(kind, x, y, z, much);
    });
    eye.step(battle, dt, aspect);
  };
  const goal = () => (!find ? clock() < Number(t) : !found ? clock() < 220 : since < after);
  while (goal()) {
    frame();
    if (find) {
      if (found) since += dt;
      else if (clock() > Number(t) && (battle.gorilla.act === find || battle.stage === find)) found = find;
    }
    // The effects count their own time.
    if (goal()) made.pass(dt * battle.pace);
  }
  const { camera } = room;
  const { gorilla, crowd } = battle;
  const [, , him, ...others] = made.scene.children;
  him!.visible = options.only !== 'place';
  for (const other of others) other.visible = options.only !== 'him';
  room.scene.background = options.only === 'him' ? new THREE.Color(0, 1, 0) : null;
  if (options.own) {
    // `x` and `z`: what it looks at, to his left and in front of him.
    const [sin, cos] = [Math.sin(gorilla.yaw), Math.cos(gorilla.yaw)];
    const from = (x: number, z: number): [number, number] => [gorilla.x + x * cos + z * sin, gorilla.z + z * cos - x * sin];
    const [[x, z], [atX, atZ]] = [from(camera.position.x, camera.position.z), from(Number(options.x ?? 0), Number(options.z ?? 0))];
    Object.assign(eye.view, { x, y: camera.position.y, z, fov: camera.fov, roll: Number(options.roll ?? 0), atX, atY: Number(options.aim ?? 1), atZ });
  }
  made.eye.aspect = aspect;
  made.show(battle, eye.view, dt);
  camera.copy(made.eye, false);
  camera.updateMatrixWorld();
  console.info(`${battle.stage} ${battle.time.toFixed(2)} ${gorilla.act} ${gorilla.time.toFixed(2)} left ${crowd.left} clinging ${crowd.clinging} health ${gorilla.health.toFixed(2)} anger ${gorilla.anger.toFixed(2)} falling ${crowd.tumble.count()} triangles ${made.triangles()}`);
}
