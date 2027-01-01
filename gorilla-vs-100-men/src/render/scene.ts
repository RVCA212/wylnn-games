/** Everything in the clearing in one scene: the ground and the jungle, the gorilla, the men, and what flies. */
import { readAsset } from '@wylnn/sdk';
import * as THREE from 'three/webgpu';
import type { ApeNotes } from '../sim/ape';
import type { Battle } from '../sim/battle';
import { MEN, type MoveBook } from '../sim/crowd';
import type { View } from '../sim/eye';
import type { ManBoneEnds } from '../sim/tumble';
import { createPeople } from '../world/people';
import { unpackNumbers, type Unpacked } from '../world/pack';
import { createClearing } from './clearing';
import { createEffects } from './effects';
import { createGorilla, type GorillaNotes } from './gorilla';
import { createBlobs } from './litter';
import { aimEye, aimSun, clock, sun } from './look';
import { createMen, type MenNotes, type MoveNotes } from './men';
import { loadTexture } from './textures';
import apeFile from '../../assets/gorilla.glb';
import apeBumps from '../../assets/gorilla-bumps.jpg';
import apeSkin from '../../assets/gorilla-skin.jpg';
import menFile from '../../assets/men.glb';
import menBumps from '../../assets/men-bumps.jpg';
import menColors from '../../assets/men.jpg';
import movesFile from '../../assets/moves.glb';
import flyingPicture from '../../assets/tex/flying.jpg';
import furPicture from '../../assets/tex/fur.jpg';

/** The bodies and the motions. The fight needs them as well as the picture. */
export interface Files {
  ape: Unpacked<GorillaNotes & ApeNotes>;
  men: Unpacked<MenNotes & { bones: ManBoneEnds[] }>;
  moves: Unpacked<MoveNotes & MoveBook>;
}

export async function readFiles(): Promise<Files> {
  const [ape, men, moves] = await Promise.all([readAsset(apeFile), readAsset(menFile), readAsset(movesFile)]);
  return { ape: unpackNumbers(ape), men: unpackNumbers(men), moves: unpackNumbers(moves) };
}

export interface Scene {
  scene: THREE.Scene;
  eye: THREE.PerspectiveCamera;
  /** Puts everybody and the eye where they are now. */
  show(battle: Battle, view: View, dt: number): void;
  /** Something happened in the fight, see sim/events.ts. */
  happen(kind: number, x: number, y: number, z: number, much: number): void;
  /** Time goes on for what flies, without a picture. */
  pass(dt: number): void;
  /** A new fight: nothing flies, and the ground is whole. */
  clear(): void;
  /** How much there is to draw, from 0 to 1, for slow phones. */
  detail(much: number): void;
  /** For a look at the work. */
  triangles(): number;
}

/** How many pictures `createScene` loads. It calls `loaded` after each. */
export const PICTURES = 15;

export async function createScene(files: Files, loaded: () => void = () => {}): Promise<Scene> {
  const load = async (file: number, repeat = false) => {
    const texture = await loadTexture(file, { repeat });
    loaded();
    return texture;
  };
  const [skin, bumps, fur, colors, folds, flying, clearing] = await Promise.all([load(apeSkin), load(apeBumps), load(furPicture, true), load(menColors), load(menBumps), load(flyingPicture), createClearing(loaded)]);
  const scene = new THREE.Scene();
  const eye = new THREE.PerspectiveCamera(48, 2, 0.15, 130);
  const gorilla = createGorilla(files.ape, { skin, bumps, fur });
  const men = createMen(files.men, files.moves, { color: colors, bumps: folds }, createPeople());
  const blobs = createBlobs(MEN + 1);
  const effects = createEffects({ flying, mud: clearing.mud });
  // Only the bodies themselves throw shadows, not the layers of fur.
  sun.shadow.camera.layers.set(1);
  scene.add(sun, sun.target, gorilla.object, men.object, clearing.object, blobs.mesh, effects.object);
  const ahead = new THREE.Vector3();
  let finer = 1;
  return {
    scene,
    eye,
    happen: effects.happen,
    pass: effects.step,
    clear: effects.clear,
    triangles: men.triangles,
    detail(much) {
      finer = 0.65 + 0.35 * much;
      clearing.grass.detail(0.4 + 0.6 * much);
      gorilla.layers(Math.round(8 + 8 * much));
    },
    show(battle, view, dt) {
      const { crowd } = battle;
      const ape = battle.gorilla;
      clock.value += dt;
      effects.step(dt * battle.pace);
      eye.fov = view.fov;
      eye.updateProjectionMatrix();
      eye.position.set(view.x, view.y, view.z);
      eye.up.set(Math.sin(view.roll), Math.cos(view.roll), 0);
      eye.lookAt(view.atX, view.atY, view.atZ);
      eye.updateMatrixWorld();
      eye.getWorldDirection(ahead);
      aimEye(eye);
      aimSun(ape.x, ape.z);
      const flat = Math.hypot(ahead.x, ahead.z) || 1;
      clearing.grass.look(eye.position.x + (ahead.x / flat) * 10.5, eye.position.z + (ahead.z / flat) * 10.5);
      const falling = crowd.draw(men.state, men.loose);
      men.show(eye, falling, finer);
      gorilla.show(ape.ape.rows, ape.jaw, ape.swing);
      const { data } = blobs;
      data[0] = ape.x;
      data[1] = ape.z;
      data[2] = 1.75;
      data[3] = 0.9 * Math.max(0, 1 - ape.y * 0.5);
      for (let i = 0; i < MEN; i += 1) {
        const at = (i + 1) * 4;
        data[at] = crowd.x[i]!;
        data[at + 1] = crowd.z[i]!;
        data[at + 2] = 0.6;
        // `y` of a man who falls is the height of his middle.
        data[at + 3] = 0.72 * Math.max(0, 1 - Math.max(0, men.state[i * 16 + 1]! - 0.3) * 0.8);
      }
      blobs.show(MEN + 1);
    },
  };
}

