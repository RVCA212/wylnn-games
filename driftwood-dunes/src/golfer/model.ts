/**
 * Reads the golfer's model, `assets/person/person.glb`. It is a plain GLB file with one mesh for each piece of
 * the body or the clothes, and a node for each joint. This reads only what that one file has in it.
 */
import type { Vec3 } from './rig';

export interface Part {
  position: Float32Array;
  normal: Float32Array;
  uv: Float32Array;
  /** Four bones for each corner, and how much each of them moves it. */
  joints: Uint8Array;
  weights: Uint8Array;
  index: Uint16Array;
}

export interface Model {
  parts: Record<string, Part>;
  /** Where the joints are while the model stands with the arms out, looking along y. */
  joints: Record<string, Vec3>;
}

interface Gltf {
  nodes: Array<{ name: string; translation?: [number, number, number] }>;
  meshes: Array<{ name: string; primitives: Array<{ attributes: Record<string, number>; indices: number }> }>;
  accessors: Array<{ bufferView: number; count: number; type: string }>;
  bufferViews: Array<{ byteOffset: number }>;
}

const SIZE: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

export function readModel(bytes: ArrayBuffer): Model {
  const head = new DataView(bytes);
  const jsonLength = head.getUint32(12, true);
  let text = '';
  // In pieces: a call takes only so many arguments.
  for (let at = 20; at < 20 + jsonLength; at += 4096) text += String.fromCharCode(...new Uint8Array(bytes, at, Math.min(4096, 20 + jsonLength - at)));
  const file = JSON.parse(text) as Gltf;
  const data = 20 + jsonLength + 8;
  const place = (id: number): [number, number] => {
    const accessor = file.accessors[id]!;
    return [data + file.bufferViews[accessor.bufferView]!.byteOffset, accessor.count * SIZE[accessor.type]!];
  };
  const parts: Record<string, Part> = {};
  for (const mesh of file.meshes) {
    const { attributes, indices } = mesh.primitives[0]!;
    parts[mesh.name] = {
      position: new Float32Array(bytes, ...place(attributes.POSITION!)),
      normal: new Float32Array(bytes, ...place(attributes.NORMAL!)),
      uv: new Float32Array(bytes, ...place(attributes.TEXCOORD_0!)),
      joints: new Uint8Array(bytes, ...place(attributes.JOINTS_0!)),
      weights: new Uint8Array(bytes, ...place(attributes.WEIGHTS_0!)),
      index: new Uint16Array(bytes, ...place(indices)),
    };
  }
  const joints: Record<string, Vec3> = {};
  for (const node of file.nodes) if (node.translation) joints[node.name] = { x: node.translation[0], y: node.translation[1], z: node.translation[2] };
  return { parts, joints };
}
