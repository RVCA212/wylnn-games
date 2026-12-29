/** Pictures from files to the graphics chip. */
import { readAsset } from '@wylnn/sdk';
import * as THREE from 'three/webgpu';

/** The phone's own version takes the bytes of a file, where a browser wants a Blob. */
declare function createImageBitmap(bytes: ArrayBuffer): Promise<unknown>;

export async function loadTexture(file: number, { repeat = false, small = true }: { repeat?: boolean; small?: boolean } = {}): Promise<THREE.Texture> {
  const picture = await createImageBitmap(await readAsset(file));
  const texture = new THREE.Texture(picture as HTMLImageElement);
  texture.flipY = false;
  // `small`: with smaller copies of itself, for when it is far away.
  texture.generateMipmaps = small;
  texture.minFilter = small ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  texture.wrapS = texture.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  texture.anisotropy = small ? 8 : 1;
  texture.needsUpdate = true;
  return texture;
}
