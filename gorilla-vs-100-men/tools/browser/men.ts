import { readAsset } from '@wylnn/sdk';
import * as THREE from 'three/webgpu';
import { normalWorld, vec3 } from 'three/tsl';
import { aimSun, lit, paint, sun, sunHere } from '../../src/render/look';
import { MAN_STATE, PARTS, createMen, type MenFigures, type MenNotes, type MoveNotes } from '../../src/render/men';
import { loadTexture } from '../../src/render/textures';
import { unpackNumbers } from '../../src/world/pack';
import type { Room } from './studio';
import model from '../../assets/men.glb';
import movesFile from '../../assets/moves.glb';
import colorPicture from '../../assets/men.jpg';
import bumpsPicture from '../../assets/men-bumps.jpg';

let men: MenFigures | null = null;
let moves: MoveNotes;
const COUNT = 40;

const TOPS = ['#2f5fa8', '#e8e6e0', '#3c7a45', '#a5302a', '#d8b13a', '#22252b', '#7a8ea8', '#6b4a8a', '#c86a2a', '#8fb7cf'];
const BOTTOMS = ['#3d5878', '#23304a', '#8a7a5a', '#2c2c2e', '#5c6a4a', '#54708c'];
const HAIRS = ['#1b1310', '#3a2416', '#6b4523', '#a5793c', '#0c0b0b', '#7d7d7a'];

export async function show({ scene, camera }: Room, options: Record<string, number | string>): Promise<void> {
  if (!men) {
    const [file, motion, color, bumps] = await Promise.all([readAsset(model), readAsset(movesFile), loadTexture(colorPicture), loadTexture(bumpsPicture)]);
    const kinds = Array.from({ length: COUNT }, (_, i) => (options.kind === undefined ? i % 10 : Number(options.kind)));
    const tints = new Float32Array(COUNT * PARTS * 4);
    const put = (i: number, part: number, color: string, scale: number, gloss: number) => {
      const c = new THREE.Color(color);
      tints.set([c.r * scale, c.g * scale, c.b * scale, gloss], (i * PARTS + part) * 4);
    };
    for (let i = 0; i < COUNT; i += 1) {
      put(i, 0, '#ffffff', 1, 0.16);
      put(i, 1, HAIRS[(i * 5 + 1) % HAIRS.length]!, 2, 0.1);
      put(i, 2, TOPS[(i * 3) % TOPS.length]!, 2, 0.02);
      put(i, 3, BOTTOMS[(i * 7) % BOTTOMS.length]!, 2, 0.02);
      put(i, 4, '#ffffff', 1, 0.08);
    }
    const motions = unpackNumbers<MoveNotes>(motion);
    moves = motions.notes;
    men = createMen(unpackNumbers<MenNotes>(file), motions, { color, bumps }, { kinds, tints });
    sun.shadow.camera.layers.set(1);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), paint(lit({ color: vec3(0.16, 0.14, 0.08), normal: normalWorld, sun: sunHere() })));
    scene.add(men.object, ground, sun, sun.target);
    scene.background = new THREE.Color(0.25, 0.35, 0.2);
  }
  aimSun(0, 0);
  const { state } = men;
  state.fill(0);
  const across = Number(options.across ?? 10);
  const names = String(options.moves ?? options.move ?? 'idle').split('+');
  const gap = Number(options.gap ?? 1.15);
  const lines = names.length;
  names.forEach((name, line) => {
    const move = moves.moves[name]!;
    for (let k = 0; k < across; k += 1) {
      const i = line * across + k;
      if (i >= COUNT) return;
      const at = i * MAN_STATE;
      const yaw = (Number(options.yaw ?? 40) * Math.PI) / 180;
      state.set([(k - (across - 1) / 2) * gap, 0, ((lines - 1) / 2 - line) * -2.4, 1, 0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)], at);
      const row = move.start + (options.at !== undefined ? Number(options.at) * (move.frames - 1) : across > 1 ? ((move.frames - 1) * k) / (move.loop ? across : across - 1) : 0);
      state.set([row, row, 0, 0, Number(options.mud ?? 0), 1, 0, 0], at + 8);
    }
  });
  men.show(camera, false, Number(options.finer ?? 1));
}
