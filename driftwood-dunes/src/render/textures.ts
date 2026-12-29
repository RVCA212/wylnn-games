/**
 * The pictures of the game. Most of them are not colour pictures: see `tools/bake.ts`, `tools/light.ts` and
 * `tools/boughs.ts` for what their red, green and blue mean.
 */
import { readAsset } from '@wylnn/sdk';
import * as THREE from 'three/webgpu';
import boughs from '../../assets/course/boughs.jpg';
import detail from '../../assets/course/detail.jpg';
import noise from '../../assets/course/noise.jpg';
import relief from '../../assets/course/relief.jpg';
import shade from '../../assets/course/shade.jpg';
import turf from '../../assets/course/turf.jpg';
import person from '../../assets/person/person.jpg';

/** The phone's own version takes the bytes of a file, where a browser wants a Blob. */
declare function createImageBitmap(bytes: ArrayBuffer): Promise<unknown>;

const FILES = { turf, relief, shade, detail, noise, boughs, person };
/** These repeat over the ground. The others are maps of the course, or belong to one model. */
const REPEATS: ReadonlyArray<keyof typeof FILES> = ['detail', 'noise'];

export type Textures = Record<keyof typeof FILES, THREE.Texture>;

async function loadTexture(file: number, repeat: boolean): Promise<THREE.Texture> {
  const picture = await createImageBitmap(await readAsset(file));
  const texture = new THREE.Texture(picture as HTMLImageElement);
  texture.flipY = false;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.wrapS = texture.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

export async function loadTextures(): Promise<Textures> {
  const names = Object.keys(FILES) as Array<keyof typeof FILES>;
  const loaded = await Promise.all(names.map((name) => loadTexture(FILES[name], REPEATS.includes(name))));
  return Object.fromEntries(names.map((name, i) => [name, loaded[i]!])) as Textures;
}
