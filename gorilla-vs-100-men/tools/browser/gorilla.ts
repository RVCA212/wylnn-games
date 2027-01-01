import { readAsset } from '@wylnn/sdk';
import * as THREE from 'three/webgpu';
import { normalWorld, positionWorld, vec3 } from 'three/tsl';
import { aimSun, lit, paint, sun, sunHere, clock } from '../../src/render/look';
import { createGorilla, type GorillaNotes } from '../../src/render/gorilla';
import { loadTexture } from '../../src/render/textures';
import { unpackNumbers } from '../../src/world/pack';
import { POSE, createApe, type Ape, type ApeNotes } from '../../src/sim/ape';
import { ALERT, CARRY, MOTIONS, breathe, gallop, sample, type MotionName } from '../../src/sim/poses';
import { rowsOf } from '../../src/math/quat';
import type { Room } from './studio';
import model from '../../assets/gorilla.glb';
import skinPicture from '../../assets/gorilla-skin.jpg';
import bumpsPicture from '../../assets/gorilla-bumps.jpg';
import furPicture from '../../assets/tex/fur.jpg';

let figure: ReturnType<typeof createGorilla> | null = null;
let notes: GorillaNotes;
let ape: Ape;
const pose = new Float32Array(POSE.size);

export async function show({ scene }: Room, options: Record<string, any>): Promise<void> {
  if (!figure) {
    const file = unpackNumbers<GorillaNotes>(await readAsset(model));
    notes = file.notes;
    ape = createApe(file.notes as unknown as ApeNotes);
    const [skin, bumps, fur] = await Promise.all([loadTexture(skinPicture), loadTexture(bumpsPicture), loadTexture(furPicture, { repeat: true })]);
    figure = createGorilla(file, { skin, bumps, fur });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), paint(lit({ color: vec3(0.16, 0.12, 0.07), normal: normalWorld, sun: sunHere() })));
    scene.add(figure.object, ground, sun, sun.target);
    scene.background = new THREE.Color(0.25, 0.35, 0.2);
    void positionWorld;
  }
  // `dark=1`: nothing but him, for the small picture of his face on the glass. `green=1`: to cut him out, for the icon. `bare=1`: without shadows.
  if (options.dark) scene.background = new THREE.Color(0.1, 0.12, 0.1);
  if (options.green) scene.background = new THREE.Color(0, 1, 0);
  scene.children[1]!.visible = !options.dark && !options.green;
  figure.object.traverse((part) => {
    if (part instanceof THREE.Mesh) part.castShadow = !options.bare && part.userData.shadow !== false;
  });
  const parts = options.parts ?? 7;
  figure.object.children[0]!.visible = (parts & 2) > 0;
  figure.object.children[1]!.visible = (parts & 4) > 0;
  aimSun(0, 0);
  clock.value = options.time ?? 0;
  let rows = new Float32Array(notes.bones.length * 12);
  let roar = options.roar ?? 0;
  const move = options.move as string | undefined;
  if (!move) notes.bones.forEach((bone, i) => rowsOf(rows, i * 12, [0, 0, 0, 1], 0, bone.from, 0, bone.from, 0));
  else {
    if (move === 'alert') {
      pose.set(ALERT);
      breathe(pose, options.at ?? 0, 0);
    } else if (move === 'carry') pose.set(CARRY);
    else if (move === 'gallop') gallop(pose, options.at ?? 0, options.speed ?? 6.5, options.low ?? 0);
    else sample(pose, MOTIONS[move as MotionName], options.at ?? 0);
    ape.solve(pose, 0, options.up ?? 0, 0, ((options.yaw ?? 0) * Math.PI) / 180);
    rows = ape.rows as Float32Array<ArrayBuffer>;
    roar = pose[POSE.jaw]!;
  }
  figure.layers(options.layers ?? 14);
  figure.show(rows, roar, { x: 0, y: 0, z: 0 });
}
