/** The clearing on a screen: everything in it, and the glass with the bars and the controls on top. */
import * as THREE from 'three/webgpu';
import type { Battle } from '../sim/battle';
import type { View } from '../sim/eye';
import type { Hud } from '../ui/hud';
import type { Pads } from '../ui/pads';
import { createDash, type DashPlace } from './dash';
import { PICTURES, createScene, readFiles, type Files } from './scene';
import { loadTexture } from './textures';
import lettersPicture from '../../assets/ui/letters.png';

/** The part of the phone's canvas that is needed here. */
export interface Screen {
  canvas: unknown;
  present(): void;
}

/** What is on the glass over the picture. */
export interface Glass {
  hud: Hud;
  pads: Pads;
  place: DashPlace;
  /** How far the buttons are there, and how dark it is behind what is written on the left half, from 0 to 1. */
  controls: number;
  shade: number;
}

export interface Stage {
  /** The bodies and the motions, for the fight. */
  files: Files;
  resize(width: number, height: number, pixelRatio: number): void;
  /** Draws the next picture, `dt` seconds after the last one. */
  draw(battle: Battle, view: View, dt: number, glass: Glass): void;
  /** Something happened in the fight, see sim/events.ts. */
  happen(kind: number, x: number, y: number, z: number, much: number): void;
  clear(): void;
  /** How much there is to draw, from 0 to 1. */
  detail(much: number): void;
  dispose(): void;
}

/** Opens the stage. `progress` goes from 0 to 1. */
export async function createStage(screen: Screen, progress: (done: number) => void): Promise<Stage> {
  // The picture starts solid: what is half clear keeps the alpha it finds, so the app behind the game would shine through it.
  const renderer = new THREE.WebGPURenderer({ canvas: screen.canvas as HTMLCanvasElement, context: screen as unknown as GPUCanvasContext, antialias: true, alpha: false });
  // The materials make the final colors themselves, see look.ts.
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  await renderer.init();
  let done = 0;
  const loaded = () => progress((done += 1) * (0.62 / (PICTURES + 2)));
  const files = await readFiles();
  loaded();
  const [world, letters] = await Promise.all([createScene(files, loaded), loadTexture(lettersPicture)]);
  loaded();
  const { scene, eye } = world;
  const dash = createDash(letters);
  scene.add(dash.mesh);
  // Every kind of thing gets its program for the graphics chip now, and not in the middle of the fight.
  const parts: THREE.Object3D[] = [];
  scene.traverse((part) => {
    if ((part as THREE.Mesh).isMesh) parts.push(part);
  });
  const hidden = parts.filter((part) => !part.visible);
  for (const part of hidden) part.visible = true;
  for (let i = 0; i < parts.length; i += 1) {
    await renderer.compileAsync(parts[i]!, eye, scene);
    progress(0.62 + (0.38 * (i + 1)) / parts.length);
  }
  for (const part of hidden) part.visible = false;

  return {
    files,
    happen: world.happen,
    clear: world.clear,
    detail: world.detail,
    resize(width, height, pixelRatio) {
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(width, height, false);
      eye.aspect = width / height;
      dash.resize(width, height);
    },
    draw(battle, view, dt, { hud, pads, place, controls, shade }) {
      world.show(battle, view, dt);
      dash.move(hud, battle, pads, place, controls, shade);
      renderer.render(scene, eye);
      screen.present();
    },
    dispose() {
      renderer.dispose();
    },
  };
}
