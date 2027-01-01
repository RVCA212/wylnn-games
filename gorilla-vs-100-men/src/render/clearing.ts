/** Everything that stands still: the ground with its grass and mud, and the jungle around it. */
import * as THREE from 'three/webgpu';
import { createGrass, type Grass } from './grass';
import { createGround } from './ground';
import { createJungle } from './jungle';
import { createLitter } from './litter';
import { canopy } from './look';
import { createShafts } from './shafts';
import { loadTexture } from './textures';
import behindPicture from '../../assets/tex/behind.jpg';
import clearingPicture from '../../assets/tex/clearing.jpg';
import grassPicture from '../../assets/tex/grass.jpg';
import grassMorePicture from '../../assets/tex/grass-more.jpg';
import junglePicture from '../../assets/tex/jungle.jpg';
import jungleMorePicture from '../../assets/tex/jungle-more.jpg';
import mudPicture from '../../assets/tex/mud.jpg';
import mudMorePicture from '../../assets/tex/mud-more.jpg';

export interface Clearing {
  object: THREE.Group;
  grass: Grass;
  /** The picture of the mud, for what flies out of it. */
  mud: THREE.Texture;
}

export async function createClearing(loaded: () => void = () => {}): Promise<Clearing> {
  const load = async (file: number, repeat = false) => {
    const texture = await loadTexture(file, { repeat });
    loaded();
    return texture;
  };
  const [behind, map, grass, grassMore, jungle, jungleMore, mud, mudMore] = await Promise.all([
    load(behindPicture, true),
    load(clearingPicture, true),
    load(grassPicture, true),
    load(grassMorePicture, true),
    load(junglePicture),
    load(jungleMorePicture),
    load(mudPicture, true),
    load(mudMorePicture, true),
  ]);
  canopy.value = map;
  const object = new THREE.Group();
  const field = createGrass();
  // From front to back, as good as it gets: what is hidden costs the least that way.
  object.add(field.mesh, createLitter(mud), createGround({ mud, mudMore, grass, grassMore }), createJungle({ color: jungle, more: jungleMore, behind }), createShafts());
  return { object, grass: field, mud };
}
