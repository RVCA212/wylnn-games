/** A slope on the screen: the snow, the mountains round it, the racer and their ghost, and the clock and the controls on top. */
import { readAsset } from '@wylnn/sdk';
import * as THREE from 'three/webgpu';
import type { Dials } from '../sim/hud';
import type { Pose } from '../sim/pose';
import type { Shown } from '../sim/show';
import type { View } from '../sim/views';
import { vec } from '../math/vec';
import { MOOD, sunOf } from '../world/light';
import { heightAt } from '../world/ground';
import { unpackNumbers } from '../world/pack';
import type { Massif } from '../world/massif';
import type { Place } from '../world/place';
import { createCrowd, createCrowdLook, crowdOf, type Crowd } from './crowd';
import { createDash, type Controls, type DashPlace } from './dash';
import { createFurniture, createFurnitureLook, type Furniture } from './furnish';
import { createLine } from './line';
import { aimSun, aloft, clock, lightMap, setMood, sun } from './look';
import { createMountain, type Mountain } from './massif';
import { createRacer } from './racer';
import { breathe, createRest } from './rest';
import { createRing } from './ring';
import { createCliffLook, createCliffs, type Cliffs } from './cliffs';
import { createRockLook, createRocks, rockShape, type Rocks } from './rocks';
import { createSnow, createSnowLook, type Snow } from './snow';
import { createSpray } from './spray';
import { loadTexture } from './textures';
import { createTrail } from './trail';
import { createTreeLook, createTrees, type Trees } from './trees';
import { createVista } from './vista';
import { createWind } from './wind';
import racerModel from '../../assets/racer.glb';
import clothsPicture from '../../assets/tex/cloths.jpg';
import snowPicture from '../../assets/tex/snow.jpg';
import tracksPicture from '../../assets/tex/tracks.jpg';
import treesPicture from '../../assets/tex/trees.jpg';
import lettersPicture from '../../assets/ui/letters.png';

/** The part of the phone's canvas that is needed here. */
export interface Screen {
  canvas: unknown;
  present(): void;
}

/** What is on the glass over the picture: the controls, and the clock with what goes with it. */
export interface Glass {
  controls: Controls;
  dials: Dials;
  place: DashPlace;
}

/** The slope and the mountain that it lies on, and the pictures that go with them. */
export interface Scenery {
  place: Place;
  massif: Massif;
  /** The light on the slope, and on the mountain. */
  light: number;
  far: number;
  front: number;
  back: number;
  top: number;
}

export interface Stage {
  resize(width: number, height: number, pixelRatio: number): void;
  /** Puts another slope on the stage. `progress` goes from 0 to 1. */
  load(scenery: Scenery, progress?: (done: number) => void): Promise<void>;
  /** Draws the next picture, `dt` seconds after the last one. */
  draw(what: Shown, dt: number, glass: Glass | null): void;
  /** Snow flies up: under a landing, or round a fall. And it comes down, from a tree that was hit. */
  burst(pose: Pose, strength: number): void;
  shed(pose: Pose): void;
  /** The racer is somewhere else all of a sudden: the track and the snow in the air are gone. */
  cut(): void;
  dispose(): void;
}

/** Metres from the eye at which the picture begins. */
const NEAR = 0.15;

/** The people at the finish are there from so many metres before it. */
const CROWD_SEEN = 480;

/** What is on the stage only for one slope. */
interface World {
  ground: Place['ground'];
  snow: Snow;
  mountain: Mountain;
  trees: Trees;
  /** The trees on the mountain. */
  woods: Trees;
  furniture: Furniture;
  crowd: Crowd;
  rocks: Rocks;
  cliffs: Cliffs;
  /** The light on the slope and on the mountain round it, and the mountains to the front, to the back, and the sky over them. */
  pictures: THREE.Texture[];
}

const partsOf = ({ snow, mountain, trees, woods, furniture, crowd, rocks, cliffs }: World): THREE.Object3D[] => [snow.object, mountain.object, trees.mesh, woods.mesh, furniture.object, crowd.mesh, rocks.object, cliffs.object];

export async function createStage(context: Screen): Promise<Stage> {
  // The picture starts solid: trees are drawn before the sky and keep the alpha they find, so the app behind the game would shine through them.
  const renderer = new THREE.WebGPURenderer({ canvas: context.canvas as HTMLCanvasElement, context: context as unknown as GPUCanvasContext, antialias: true, alpha: false });
  // The materials make the final colors themselves, see `look.ts`.
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  await renderer.init();

  const scene = new THREE.Scene();
  scene.add(sun, sun.target);
  const eye = new THREE.PerspectiveCamera(60, 1, NEAR, 6000);
  const vista = createVista();
  scene.add(vista.object);
  const [snowMap, tracks, spruces, cloths, letters, model] = await Promise.all([loadTexture(snowPicture, { repeat: true }), loadTexture(tracksPicture, { repeat: true }), loadTexture(treesPicture), loadTexture(clothsPicture), loadTexture(lettersPicture), readAsset(racerModel)]);
  const snowLook = createSnowLook({ snow: snowMap, tracks });
  const treeLook = createTreeLook(spruces);
  const furnitureLook = createFurnitureLook(cloths);
  const crowdLook = createCrowdLook();
  const rockLook = createRockLook({ snow: snowMap });
  const cliffLook = createCliffLook({ snow: snowMap });
  const rock = rockShape();
  const { racer, ghost } = createRacer(unpackNumbers(model), snowMap);
  scene.add(racer.object, ghost.object);
  let world: World | null = null;
  const spray = createSpray({ snow: snowMap });
  const trail = createTrail();
  const ring = createRing();
  const line = createLine();
  const wind = createWind();
  const dash = createDash(letters);
  scene.add(spray.mesh, trail.mesh, ring.mesh, line.mesh, wind.mesh, dash.mesh);
  let compiled = false;
  let marked: Shown['marks'] | null = null;
  /** Where the eye was in the last picture. */
  let seen = vec(0, 0, 0);

  const look = (view: View): void => {
    eye.fov = view.fov;
    // From high up nothing is near, and the depth of far things is worth more.
    eye.near = NEAR + aloft.value * 30;
    eye.updateProjectionMatrix();
    eye.position.set(view.x, view.y, view.z);
    const flat = Math.cos(view.pitch);
    const [ax, ay] = [Math.sin(view.yaw), Math.cos(view.yaw)];
    // Tilted to the right, the top of the picture leans to the right.
    eye.up.set(ay * Math.sin(view.roll), -ax * Math.sin(view.roll), Math.cos(view.roll));
    eye.lookAt(view.x + ax * flat, view.y + ay * flat, view.z + Math.sin(view.pitch));
    eye.updateMatrixWorld();
    vista.object.position.copy(eye.position);
    if (!world) return;
    world.snow.look(view.y);
    world.rocks.look(view.x, view.y);
    // While one rides, the woods beside the slope hide those behind them.
    world.woods.mesh.visible = aloft.value > 0;
    // From farther away than this a person is smaller than a pixel or two.
    world.crowd.mesh.visible = Math.abs(world.ground.course.plan.long - view.y) < CROWD_SEEN;
  };

  return {
    resize(width, height, pixelRatio) {
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(width, height, false);
      eye.aspect = width / height;
      dash.resize(width, height);
    },
    async load({ place, massif, light, far, front, back, top }, progress = () => {}) {
      let done = 0;
      const step = <T>(part: T): T => {
        progress((done += 1) * 0.06);
        return part;
      };
      const { ground } = place;
      const { plan } = ground.course;
      const pictures = Promise.all([loadTexture(light, { small: true }).then(step), loadTexture(far).then(step), loadTexture(front).then(step), loadTexture(back).then(step), loadTexture(top).then(step)]);
      // The old world stays until the new one is complete.
      const rest = createRest();
      const snow = step(await createSnow(ground, snowLook, rest));
      const [x, y, z] = sunOf(MOOD);
      const people = crowdOf(ground);
      const furniture = step(await createFurniture(ground, furnitureLook, vec(x, y, z), people.map(({ at }) => at), rest));
      const crowd = createCrowd(people, crowdLook);
      const trees = createTrees(place, treeLook);
      const woods = createTrees(massif, treeLook);
      const rocks = createRocks(place, rock, rockLook);
      const cliffs = createCliffs(place, cliffLook);
      const painted = await pictures;
      const mountain = createMountain(massif, painted[1]);
      const old = world;
      world = { ground, snow, mountain, trees, woods, furniture, crowd, rocks, cliffs, pictures: painted };
      if (old) for (const part of partsOf(old)) scene.remove(part);
      setMood(MOOD, plan);
      snowLook.finish.value = plan.long;
      lightMap.value = world.pictures[0]!;
      vista.show(world.pictures[2]!, world.pictures[3]!, world.pictures[4]!);
      scene.add(...partsOf(world));
      spray.clear();
      trail.clear();
      if (old) {
        for (const part of [old.snow, old.mountain, old.trees, old.woods, old.furniture, old.crowd, old.rocks, old.cliffs]) part.dispose();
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
    draw(shown, dt, glass) {
      const { pose, body, view, passed } = shown;
      racer.show(body);
      if (shown.ghost) ghost.show(shown.ghost.body);
      ghost.fade(shown.ghost?.fade ?? 0);
      if (world) {
        const { furniture, crowd, ground } = world;
        furniture.wand(shown.wand);
        crowd.cheer(shown.loud);
        trail.move(pose, body, ground);
        const { way, wide, plan } = ground.course;
        if (shown.smoke) for (const hand of [-1, 1]) spray.jet(vec(way(plan.long) + hand * (wide(plan.long) - 0.4), plan.long + 1, heightAt(ground, way(plan.long) + hand * wide(plan.long), plan.long + 1)), passed);
      }
      // After a cut to another place the eye has not flown there.
      const [ex, ey, ez] = dt > 0 ? [(view.x - seen.x) / dt, (view.y - seen.y) / dt, (view.z - seen.z) / dt] : [0, 0, 0];
      spray.move(pose, shown.deep, Math.hypot(ex, ey, ez) < 80 ? vec(ex, ey, ez) : vec(0, 0, 0), passed);
      seen = vec(view.x, view.y, view.z);
      ring.move(shown.ring, view, dt);
      if (shown.marks !== marked) {
        marked = shown.marks;
        line.lay(shown.marks);
      }
      line.show(shown.drawn);
      wind.move(view.rush, { x: pose.vx, y: pose.vy, z: pose.vz });
      aloft.value = shown.aloft;
      look(view);
      if (world) aimSun(pose.x, pose.y, pose.z + 0.8, heightAt(world.ground, pose.x, pose.y));
      if (glass) dash.move(glass.dials, glass.place, glass.controls);
      else dash.mesh.visible = false;
      clock.value += dt;
      renderer.render(scene, eye);
      context.present();
    },
    burst(pose, strength) {
      spray.burst(pose, { x: pose.vx, y: pose.vy, z: pose.vz }, strength);
    },
    shed(pose) {
      spray.shed(pose, { x: pose.vx, y: pose.vy, z: pose.vz });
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
