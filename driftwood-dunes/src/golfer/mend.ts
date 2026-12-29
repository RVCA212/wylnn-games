/** A fault in the model's file, put right when it is loaded. */
import type { Part } from './model';

/** No sound triangle covers more of the skin picture than this, and no broken one less. */
const TORN = 0.2;

/**
 * Round the wrists some triangles have corners on two different pieces of the skin picture, and would show all that
 * lies between, down to the hair. Each gets the one colour of its first corner instead.
 */
export function mendSkin(part: Part): Part {
  const { uv } = part;
  const torn: number[] = [];
  for (let k = 0; k < part.index.length; k += 3) {
    const [a, b, c] = [part.index[k]! * 2, part.index[k + 1]! * 2, part.index[k + 2]! * 2];
    const wide = Math.max(uv[a]!, uv[b]!, uv[c]!) - Math.min(uv[a]!, uv[b]!, uv[c]!);
    const high = Math.max(uv[a + 1]!, uv[b + 1]!, uv[c + 1]!) - Math.min(uv[a + 1]!, uv[b + 1]!, uv[c + 1]!);
    if (Math.max(wide, high) > TORN) torn.push(k);
  }
  // The other triangles go on using the old corners, so these get new ones.
  const from = [...Array(part.position.length / 3).keys(), ...torn.flatMap((k) => [...part.index.subarray(k, k + 3)])];
  const pick = <T extends Float32Array | Uint8Array>(list: T, size: number): T => {
    const out = new (list.constructor as new (length: number) => T)(from.length * size);
    from.forEach((old, i) => out.set(list.subarray(old * size, (old + 1) * size), i * size));
    return out;
  };
  const mended: Part = { position: pick(part.position, 3), normal: pick(part.normal, 3), uv: pick(uv, 2), joints: pick(part.joints, 4), weights: pick(part.weights, 4), index: part.index.slice() };
  torn.forEach((k, t) => {
    const first = part.position.length / 3 + t * 3;
    mended.index.set([first, first + 1, first + 2], k);
    for (let i = 1; i < 3; i += 1) mended.uv.copyWithin((first + i) * 2, first * 2, first * 2 + 2);
  });
  return mended;
}
