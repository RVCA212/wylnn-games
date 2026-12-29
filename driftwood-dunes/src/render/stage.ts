/** The course on the screen: the ground, the sky, the water, and everything that stands or moves on it. */
import * as THREE from 'three/webgpu';
import type { Land } from '../course/land';
import { newManner } from '../golfer/rig';
import type { View } from '../sim/camera';
import type { Weather } from '../sim/weather';
import { createGolfer, type GolferLook } from './golfer';
import { createGrass } from './grass';
import { createGround, type Ground } from './ground';
import { aimSun, air, clock, setWeather, sun } from './look';
import { createOverlay, type Overlay } from './overlay';
import { createBall, createBeacon, createFlag, createTeeMarkers, type BallLook, type BeaconLook, type FlagLook } from './props';
import { createRain } from './rain';
import { createRibbon, type Ribbon } from './ribbon';
import { createSky } from './sky';
import { loadTextures } from './textures';
import { createTrees } from './trees';
import { createLake, createSea } from './water';

/** The part of the phone's canvas that is needed here. */
export interface Screen {
  canvas: unknown;
  present(): void;
}

export type { View };

export interface Stage {
  ground: Ground;
  ball: BallLook;
  flag: FlagLook;
  path: Ribbon;
  trail: Ribbon;
  golfer: GolferLook;
  beacon: BeaconLook;
  overlay: Overlay;
  eye: THREE.PerspectiveCamera;
  /** The size in points, and how many pixels a point has. */
  resize(width: number, height: number, pixelRatio: number): void;
  weather(id: Weather['id'], wet: number, windX: number, windZ: number): void;
  /** Draws a picture. `detail` is how far the fine ground reaches: 1 is the usual. */
  draw(view: View, dt: number, detail?: number): void;
  dispose(): void;
}

/** Builds all of it. `progress` hears how much is done, from 0 to 1. */
export async function createStage(context: Screen, land: Land, progress: (done: number) => void = () => {}): Promise<Stage> {
  const done = async (share: number): Promise<void> => {
    progress(share);
    await new Promise((resolve) => setTimeout(resolve, 0));
  };
  await done(0.02);
  const renderer = new THREE.WebGPURenderer({ canvas: context.canvas as HTMLCanvasElement, context: context as unknown as GPUCanvasContext, antialias: true });
  // The materials make the final colours themselves, see `look.ts`.
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  await renderer.init();
  await done(0.08);

  const scene = new THREE.Scene();
  const eye = new THREE.PerspectiveCamera(50, 1, 0.3, 9000);
  const tex = await loadTextures();
  await done(0.3);

  const first = land.course.holes[0]!.tee;
  const ground = createGround(land, tex);
  const sky = createSky(tex);
  const ball = createBall();
  const flag = createFlag();
  const path = createRibbon(260, 'dashed');
  const trail = createRibbon(200, 'tail');
  const beacon = createBeacon();
  const overlay = createOverlay();
  const rain = createRain();
  const trees = createTrees(land, tex);
  const grass = createGrass(land, tex, ground.heights);
  const golfer = await createGolfer(tex.person);
  golfer.pose(first.x, first.z, 0, 'iron', { part: 'back', at: 0 }, newManner(), land.heightAt);
  scene.add(sun, sun.target, ...golfer.objects);
  scene.add(sky, ground.mesh, ...grass.meshes, ...trees.meshes, createTeeMarkers(land), flag.mesh, ball.mesh, createSea(ground.heights, tex), createLake(ground.heights, tex), path.mesh, trail.mesh, beacon.mesh, rain.mesh, overlay.mesh);
  await done(0.4);

  const size = { width: 1, height: 1 };
  const look = (view: View, detail = 1): void => {
    eye.aspect = size.width / size.height;
    eye.fov = (view.fov * 180) / Math.PI;
    eye.updateProjectionMatrix();
    eye.position.set(view.x, view.y, view.z);
    eye.lookAt(view.toX, view.toY, view.toZ);
    eye.updateMatrixWorld();
    sky.position.copy(eye.position);
    ground.look(eye, detail);
    trees.look(eye, detail);
    grass.look(eye, ball.at, detail);
  };

  // The first pictures take long: the graphics chip gets its programs for them now, one by one.
  look({ x: first.x, y: land.heightAt(first.x, first.z) + 3, z: first.z, toX: first.x, toY: 0, toZ: first.z + 100, fov: 0.9 });
  const parts = [...scene.children];
  // Everything is there for this, also what is seldom seen.
  const hidden = parts.filter((part) => !part.visible);
  for (const part of hidden) part.visible = true;
  for (const [i, part] of parts.entries()) {
    await renderer.compileAsync(part, eye, scene);
    await done(0.4 + (0.58 * (i + 1)) / parts.length);
  }
  for (const part of hidden) part.visible = false;

  return {
    ground,
    ball,
    flag,
    path,
    trail,
    golfer,
    beacon,
    overlay,
    eye,
    resize(width, height, pixelRatio) {
      Object.assign(size, { width, height });
      overlay.resize(width, height);
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(width, height, false);
    },
    weather(id, wet, windX, windZ) {
      setWeather(id, wet, windX, windZ);
      rain.set(id === 'rain' ? 1 : 0);
    },
    draw(view, dt, detail = 1) {
      clock.value += dt;
      // A camera high over the course looks down through little haze.
      air.thin.value = 1 / (1 + Math.max(0, view.y - land.heightAt(view.x, view.z) - 30) / 90);
      look(view, detail);
      aimSun(golfer.feet.x, golfer.feet.y + 1, golfer.feet.z);
      renderer.render(scene, eye);
      context.present();
    },
    dispose() {
      renderer.dispose();
    },
  };
}
