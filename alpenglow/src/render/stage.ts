/** A run on the screen: the snow, the mountains round it, the rider, and the controls on top. */
import { readAsset } from '@wylnn/sdk';
import * as THREE from 'three/webgpu';
import type { Body } from '../sim/body';
import type { Pose } from '../sim/pose';
import type { View } from '../sim/views';
import type { Pads } from '../ui/pads';
import { vec } from '../math/vec';
import { MOODS, sunOf } from '../world/light';
import { heightAt } from '../world/ground';
import { unpackNumbers } from '../world/pack';
import type { Place } from '../world/place';
import { sunSideOf } from '../world/runs';
import { createFurniture, createFurnitureLook, type Furniture } from './furnish';
import { createLift, createRopeLook, type Lift } from './lift';
import { createOverlay, type Gauges } from './overlay';
import { aimSun, clock, lightMap, setMood, sun } from './look';
import { breathe, createRest } from './rest';
import { createRider, type Outfit } from './rider';
import { createRockLook, createRocks, rockShape, type Rocks } from './rocks';
import { createSnow, createSnowLook, type Snow } from './snow';
import { createTreeLook, createTrees, type Trees } from './trees';
import { createSpray } from './spray';
import { loadTexture } from './textures';
import { createTrail } from './trail';
import { createVista } from './vista';
import { createWind } from './wind';
import riderModel from '../../assets/rider.glb';
import boardsPicture from '../../assets/tex/boards.jpg';
import signsPicture from '../../assets/tex/signs.jpg';
import snowPicture from '../../assets/tex/snow.jpg';
import tracksPicture from '../../assets/tex/tracks.jpg';
import treesPicture from '../../assets/tex/trees.jpg';

/** The part of the phone's canvas that is needed here. */
export interface Screen {
  canvas: unknown;
  present(): void;
}

/** What there is to see of a ride, or of a replay of it. */
export interface Shown {
  pose: Pose;
  body: Body;
  camera: View & { rush: number };
  /** Which gate comes next. */
  gate: number;
  /** Beside the piste: how deep the snow is, 0 to 1. */
  deep: number;
  /** Seconds that have gone by for the rider since the last picture. */
  passed: number;
}

/** The dial and the button, and how much of them shows. */
export interface Controls {
  pads: Pads;
  gauges: Gauges;
  shown: number;
}

/** The pictures of a run and its mood. */
export interface Scenery {
  place: Place;
  light: number;
  front: number;
  back: number;
  top: number;
}

export interface Stage {
  scene: THREE.Scene;
  resize(width: number, height: number, pixelRatio: number): void;
  /** Puts another run on the stage. `progress` goes from 0 to 1. */
  load(scenery: Scenery, progress?: (done: number) => void): Promise<void>;
  look(view: View): void;
  /** Draws the next picture, `dt` seconds after the last one. */
  draw(what: Shown, dt: number, controls: Controls | null): void;
  render(dt: number): void;
  wear(outfit: Outfit): void;
  /** Snow flies up: under a landing, or round a fall. */
  burst(pose: Pose, strength: number): void;
  /** The rider is somewhere else all of a sudden: the track and the snow in the air are gone. */
  cut(): void;
  dispose(): void;
}

/** What is on the stage only for one run. */
interface World {
  ground: Place['ground'];
  snow: Snow;
  trees: Trees;
  furniture: Furniture;
  rocks: Rocks;
  lift: Lift | null;
  /** The light on the snow, and the mountains to the front, to the back, and the sky over them. */
  pictures: THREE.Texture[];
}

const partsOf = ({ snow, trees, furniture, rocks, lift }: World): THREE.Object3D[] => [snow.object, trees.mesh, furniture.object, rocks.object, ...(lift ? [lift.object] : [])];

export async function createStage(context: Screen): Promise<Stage> {
  const renderer = new THREE.WebGPURenderer({ canvas: context.canvas as HTMLCanvasElement, context: context as unknown as GPUCanvasContext, antialias: true });
  // The materials make the final colors themselves, see `look.ts`.
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  await renderer.init();

  const scene = new THREE.Scene();
  scene.add(sun, sun.target);
  const eye = new THREE.PerspectiveCamera(60, 1, 0.15, 2200);
  const vista = createVista();
  scene.add(vista.object);
  const [snowMap, tracks, boards, spruces, signs, model] = await Promise.all([loadTexture(snowPicture, { repeat: true }), loadTexture(tracksPicture, { repeat: true }), loadTexture(boardsPicture), loadTexture(treesPicture), loadTexture(signsPicture), readAsset(riderModel)]);
  const snowLook = createSnowLook({ snow: snowMap, tracks });
  const treeLook = createTreeLook(spruces);
  const furnitureLook = createFurnitureLook(signs);
  const rockLook = createRockLook({ snow: snowMap });
  const rock = rockShape();
  const rider = createRider(unpackNumbers(model), { boards, snow: snowMap });
  scene.add(rider.mesh);
  const ropeLook = createRopeLook();
  let world: World | null = null;
  const spray = createSpray({ snow: snowMap });
  const trail = createTrail();
  const wind = createWind();
  const overlay = createOverlay();
  scene.add(spray.mesh, trail.mesh, wind.mesh, overlay.mesh);
  let compiled = false;

  const look = (view: View): void => {
    eye.fov = view.fov;
    eye.updateProjectionMatrix();
    eye.position.set(view.x, view.y, view.z);
    const flat = Math.cos(view.pitch);
    const [ax, ay] = [Math.sin(view.yaw), Math.cos(view.yaw)];
    // Tilted to the right, the top of the picture leans to the right.
    eye.up.set(ay * Math.sin(view.roll), -ax * Math.sin(view.roll), Math.cos(view.roll));
    eye.lookAt(view.x + ax * flat, view.y + ay * flat, view.z + Math.sin(view.pitch));
    eye.updateMatrixWorld();
    vista.object.position.copy(eye.position);
    world?.snow.look(view.y);
    world?.rocks.look(view.x, view.y);
    world?.lift?.move(view.y);
  };
  const render = (dt: number): void => {
    clock.value += dt;
    renderer.render(scene, eye);
    context.present();
  };

  return {
    scene,
    resize(width, height, pixelRatio) {
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(width, height, false);
      eye.aspect = width / height;
      eye.updateProjectionMatrix();
      overlay.resize(width, height);
    },
    async load({ place, light, front, back, top }, progress = () => {}) {
      let done = 0;
      const step = <T>(part: T): T => {
        progress((done += 1) * 0.07);
        return part;
      };
      const { ground } = place;
      const { plan } = ground.course;
      const mood = MOODS.find(({ id }) => id === plan.mood) ?? MOODS[0]!;
      const pictures = Promise.all([loadTexture(light, { small: true }).then(step), loadTexture(front).then(step), loadTexture(back).then(step), loadTexture(top).then(step)]);
      // The old world stays until the new one is complete.
      const rest = createRest();
      const snow = step(await createSnow(ground, snowLook, rest));
      const [x, y, z] = sunOf({ ...mood, sunSide: sunSideOf(plan, mood) });
      const furniture = step(await createFurniture(ground, furnitureLook, vec(x, y, z), rest));
      const trees = createTrees(place, treeLook);
      const rocks = createRocks(place, rock, rockLook);
      const lift = createLift(ground, { things: furnitureLook.things, rope: ropeLook });
      const old = world;
      world = { ground, snow, trees, furniture, rocks, lift, pictures: await pictures };
      if (old) for (const part of partsOf(old)) scene.remove(part);
      setMood(mood, plan);
      lightMap.value = world.pictures[0]!;
      vista.show(world.pictures[1]!, world.pictures[2]!, world.pictures[3]!, plan.facing);
      scene.add(...partsOf(world));
      spray.clear();
      trail.clear();
      if (old) {
        for (const part of [old.snow, old.trees, old.furniture, old.rocks, old.lift]) part?.dispose();
        for (const texture of old.pictures) texture.dispose();
      }
      progress(0.5);
      if (compiled) return;
      // The first pictures take long: the graphics chip gets its programs for them now, one by one.
      compiled = true;
      const parts = [...scene.children];
      for (const [i, part] of parts.entries()) {
        const seen = part.visible;
        part.visible = true;
        await renderer.compileAsync(part, eye, scene);
        part.visible = seen;
        progress(0.5 + (0.5 * (i + 1)) / parts.length);
        await breathe();
      }
    },
    look,
    draw({ camera, body, pose, gate, deep, passed }, dt, controls) {
      rider.show(body);
      world?.furniture.gate(gate);
      spray.move(pose, deep, passed);
      trail.move(pose);
      wind.move(camera.rush, { x: pose.vx, y: pose.vy, z: pose.vz });
      look(camera);
      if (world) aimSun(pose.x, pose.y, pose.z + 0.8, heightAt(world.ground, pose.x, pose.y));
      if (controls) overlay.move(controls.pads, controls.gauges, controls.shown);
      else overlay.mesh.visible = false;
      render(dt);
    },
    render,
    wear: rider.wear,
    burst(pose, strength) {
      spray.burst(pose, { x: pose.vx, y: pose.vy, z: pose.vz }, strength);
    },
    cut() {
      spray.clear();
      trail.clear();
    },
    dispose() {
      renderer.dispose();
    },
  };
}
