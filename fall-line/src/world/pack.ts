/** Numbers in a `.glb` file, which is the only kind of file for them that a game may carry. The tools write them, the game reads them. */

export type Numbers = Float32Array | Uint16Array | Int16Array | Uint8Array;

const KINDS = { f32: Float32Array, u16: Uint16Array, i16: Int16Array, u8: Uint8Array } as const;
type Kind = keyof typeof KINDS;

const kindOf = (data: Numbers): Kind => (data instanceof Float32Array ? 'f32' : data instanceof Uint16Array ? 'u16' : data instanceof Int16Array ? 'i16' : 'u8');

/** Lists of numbers with their names, and anything else that fits into JSON. */
export function packNumbers(lists: Record<string, Numbers>, notes: unknown): Uint8Array {
  const views: { buffer: 0; byteOffset: number; byteLength: number; name: string }[] = [];
  let size = 0;
  for (const [name, data] of Object.entries(lists)) {
    views.push({ buffer: 0, byteOffset: size, byteLength: data.byteLength, name: `${kindOf(data)}:${name}` });
    size += Math.ceil(data.byteLength / 4) * 4;
  }
  let text = JSON.stringify({ asset: { version: '2.0', generator: 'Fall Line' }, buffers: [{ byteLength: size }], bufferViews: views, extras: notes });
  while (text.length % 4) text += ' ';
  const json = Uint8Array.from(text, (letter) => letter.charCodeAt(0));
  const out = new Uint8Array(12 + 8 + json.length + 8 + size);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, out.length, true);
  view.setUint32(12, json.length, true);
  view.setUint32(16, 0x4e4f534a, true);
  out.set(json, 20);
  view.setUint32(20 + json.length, size, true);
  view.setUint32(24 + json.length, 0x004e4942, true);
  Object.values(lists).forEach((data, i) => out.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), 28 + json.length + views[i]!.byteOffset));
  return out;
}

export interface Unpacked<Notes> {
  notes: Notes;
  floats(name: string): Float32Array;
  whole(name: string): Uint16Array | Int16Array | Uint8Array;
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
  return { notes: model.extras, floats: (name) => get(name) as Float32Array, whole: (name) => get(name) as Uint16Array };
}
