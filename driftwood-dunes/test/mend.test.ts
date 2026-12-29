import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { mendSkin } from '../src/golfer/mend';
import { readModel, type Part } from '../src/golfer/model';

const file = readFileSync(new URL('../assets/person/person.glb', import.meta.url));
const { parts } = readModel(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);

/** How much of the skin picture each triangle covers. */
const spans = ({ uv, index }: Part): number[] => {
  const all: number[] = [];
  for (let k = 0; k < index.length; k += 3) {
    const at = [index[k]!, index[k + 1]!, index[k + 2]!];
    all.push(Math.max(...[0, 1].map((axis) => Math.max(...at.map((i) => uv[i * 2 + axis]!)) - Math.min(...at.map((i) => uv[i * 2 + axis]!)))));
  }
  return all;
};

describe('the mended model', () => {
  it('shows no hair and no seams on the wrists', () => {
    expect(spans(parts.arms!).filter((span) => span > 0.2)).toHaveLength(80);
    const arms = mendSkin(parts.arms!);
    expect(Math.max(...spans(arms))).toBeLessThan(0.05);
    // The shape is the same: only colours have changed.
    const places = ({ position, index }: Part): number[] => [...index].flatMap((i) => [...position.subarray(i * 3, i * 3 + 3)]);
    expect(places(arms)).toEqual(places(parts.arms!));
  });
});
