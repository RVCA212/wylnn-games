/** Numbers in a `.glb` file, which is the only kind of file for them that a game may carry. tools/art/pack.py writes them, the game reads them. */

export type Numbers = Float32Array | Uint32Array | Uint16Array | Int16Array | Uint8Array | Int8Array;

const KINDS = { f32: Float32Array, u32: Uint32Array, u16: Uint16Array, i16: Int16Array, u8: Uint8Array, i8: Int8Array } as const;
type Kind = keyof typeof KINDS;

export interface Unpacked<Notes> {
  notes: Notes;
  floats(name: string): Float32Array;
  /** Whole numbers of any kind, just as they are in the file. */
  whole<T extends Numbers = Numbers>(name: string): T;
}

export function unpackNumbers<Notes>(file: ArrayBuffer): Unpacked<Notes> {
  const view = new DataView(file);
  const length = view.getUint32(12, true);
  let text = '';
  const letters = new Uint8Array(file, 20, length);
  for (let i = 0; i < length; i += 1) text += String.fromCharCode(letters[i]!);
  const model = JSON.parse(text) as { bufferViews: { byteOffset: number; byteLength: number; name: string }[]; extras: Notes };
  const start = 28 + length;
  const lists = new Map<string, Numbers>();
  for (const { byteOffset, byteLength, name } of model.bufferViews) {
    const [kind, rest] = [name.slice(0, name.indexOf(':')) as Kind, name.slice(name.indexOf(':') + 1)];
    const List = KINDS[kind];
    lists.set(rest, new List(file, start + byteOffset, byteLength / List.BYTES_PER_ELEMENT));
  }
  const get = (name: string): Numbers => {
    const found = lists.get(name);
    if (!found) throw new Error(`No ${name} in this file`);
    return found;
  };
  return { notes: model.extras, floats: (name) => get(name) as Float32Array, whole: <T extends Numbers>(name: string) => get(name) as T };
}
