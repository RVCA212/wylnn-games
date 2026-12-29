/** The picture: the park, the mountains round it, the skier, and the rings under the thumbs. */
import { readAsset } from '@wylnn/sdk';
import * as THREE from 'three/webgpu';
import farMorning from '../../assets/tex/far-morning.jpg';
import farNight from '../../assets/tex/far-night.jpg';
import farSunset from '../../assets/tex/far-sunset.jpg';
import lightPicture from '../../assets/tex/light.jpg';
import printsPicture from '../../assets/tex/prints.png';
import skyMorning from '../../assets/tex/sky-morning.jpg';
import skyNight from '../../assets/tex/sky-night.jpg';
import skySunset from '../../assets/tex/sky-sunset.jpg';
import snowPicture from '../../assets/tex/snow.jpg';
import treesPicture from '../../assets/tex/trees.jpg';
import parkFile from '../../assets/park.glb';
import riderFile from '../../assets/rider.glb';
import type { Effects } from '../ride/effects';
import type { Pads } from '../ride/thumbs';
import { unpackNumbers } from '../world/pack';
import { aimSun, clock, lightMap, setMood, sun } from './look';
import { createMarks, type Marks } from './marks';
import { MOODS, type Mood } from './moods';
import type { Outfit } from './outfits';
import { createOverlay } from './overlay';
import { createPark, type ParkNotes } from './park';
import { breathe } from './rest';
import { createRider, type RiderNotes } from './rider';
import { createSky } from './sky';
import { createSpray } from './spray';
import { loadTexture } from './textures';
import { createTrail } from './trail';

/** The part of the phone's canvas that is needed here. */
export interface Screen {
  canvas: unknown;
  present(): void;
}

export type MoodId = 'morning' | 'sunset' | 'night';
const PICTURES: Record<MoodId, { sky: number; far: number }> = { morning: { sky: skyMorning, far: farMorning }, sunset: { sky: skySunset, far: farSunset }, night: { sky: skyNight, far: farNight } };

/** What there is to see in one picture. */
export interface Shown {
  /** Place and turn of the 24 parts of the skier. */
  S: Float32Array;
  effects: Effects;
  /** Seconds that have gone by for the skier. */
  passed: number;
  snow: (x: number, z: number) => number;
  /** The rings under the thumbs, or `null`. */
  pads: Pads | null;
  twist: number;
  fold: number;
}

export interface Stage {
  scene: THREE.Scene;
  /** The camera. Others move it, see `camera.js`. */
  eye: THREE.PerspectiveCamera;
  marks: Marks;
  resize(width: number, height: number, pixelRatio: number): void;
  /** Another time of day. The old one stays until all of its pictures are here. */
  light(id: MoodId): Promise<void>;
  wear(outfit: Outfit): void;
  /** Hides the head, for the camera on the helmet. */
  draw(what: Shown, dt: number): void;
  dispose(): void;
}

export async function createStage(context: Screen, first: { mood: MoodId; outfit: Outfit }, progress: (done: number) => void = () => {}): Promise<Stage> {
  const renderer = new THREE.WebGPURenderer({ canvas: context.canvas as HTMLCanvasElement, context: context as unknown as GPUCanvasContext, antialias: true });
  // The materials make the final colors themselves, see `look.ts`.
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  await renderer.init();
  progress(0.05);

  const scene = new THREE.Scene();
  scene.add(sun, sun.target);
  const eye = new THREE.PerspectiveCamera(60, 1, 0.12, 14000);
  const [snow, trees, prints, light, parkBytes, riderBytes] = await Promise.all([loadTexture(snowPicture, { repeat: true }), loadTexture(treesPicture), loadTexture(printsPicture), loadTexture(lightPicture), readAsset(parkFile), readAsset(riderFile)]);
  lightMap.value = light;
  progress(0.25);
  const park = await createPark(unpackNumbers<ParkNotes>(parkBytes), { snow, trees, prints });
  progress(0.4);
  const rider = createRider(unpackNumbers<RiderNotes>(riderBytes), { prints, snow });
  const sky = createSky();
  const trail = createTrail(snow);
  const spray = createSpray(snow);
  const overlay = createOverlay();
  const marks = createMarks(trail, spray);
  scene.add(...park.objects, sky.mesh, rider.mesh, trail.mesh, spray.mesh, overlay.mesh);

  let wanted: MoodId = first.mood;
  let pictures: THREE.Texture[] = [];
  const bring = async (id: MoodId): Promise<void> => {
    wanted = id;
    const mood = MOODS.find((entry) => entry.id === id) as Mood;
    const next = await Promise.all([loadTexture(PICTURES[id].sky, { small: false }), loadTexture(PICTURES[id].far)]);
    if (wanted !== id) return next.forEach((texture) => texture.dispose());
    setMood(mood);
    sky.show(next[0]!, mood.night ? [0.35, 0.4, 0.5] : mood.sun);
    park.far.value = next[1]!;
    for (const old of pictures) old.dispose();
    pictures = next;
  };
  await bring(first.mood);
  rider.wear(first.outfit);
  progress(0.5);

  // The first pictures take long: the graphics chip gets its programs for them now, one by one.
  const looks = new Set<unknown>();
  const parts = scene.children.filter((part) => {
    const look = (part as THREE.Mesh).material;
    if (!look || looks.has(look)) return false;
    looks.add(look);
    return true;
  });
  for (const [i, part] of parts.entries()) {
    const seen = part.visible;
    part.visible = true;
    await renderer.compileAsync(part, eye, scene);
    part.visible = seen;
    progress(0.5 + (0.5 * (i + 1)) / parts.length);
    await breathe();
  }

  const middle = new THREE.Vector3();
  return {
    scene,
    eye,
    marks,
    resize(width, height, pixelRatio) {
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(width, height, false);
      eye.aspect = width / height;
      eye.updateProjectionMatrix();
      overlay.resize(width, height);
    },
    light: bring,
    wear: rider.wear,
    draw({ S, effects, passed, snow: height, pads, twist, fold }, dt) {
      clock.value += dt;
      rider.show(S);
      marks.move(S, effects, passed, height);
      overlay.move(pads, twist, fold);
      middle.set((S[0]! + S[14]!) / 2, (S[1]! + S[15]!) / 2, (S[2]! + S[16]!) / 2);
      aimSun(middle, height(middle.x, middle.z));
      sky.mesh.position.copy(eye.position);
      eye.updateMatrixWorld();
      renderer.render(scene, eye);
      context.present();
    },
    dispose() {
      renderer.dispose();
    },
  };
}
