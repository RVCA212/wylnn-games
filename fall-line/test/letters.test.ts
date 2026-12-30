/** The letters of the game are a picture: what is not on it cannot be written. */
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { lay, wideOf } from '../src/ui/lay';
import { LETTERS, SHEET, type Face } from '../src/ui/letters';

const source = path.join(import.meta.dirname, '..', 'src');
const FACES: readonly Face[] = ['plain', 'heavy'];

describe('the letters', () => {
  it('are there for everything that is written with them', () => {
    for (const face of FACES) for (let code = 32; code < 127; code += 1) expect(LETTERS[face].letters).toHaveProperty([String.fromCharCode(code)]);
    // So nothing else may stand in the words of the panels, of the signs and of the runs.
    for (const name of ['Game.tsx', 'sim/hud.ts', 'sim/words.ts', 'sim/profile.ts', 'world/runs.ts', ...readdirSync(path.join(source, 'ui')).map((file) => `ui/${file}`)]) {
      expect(readFileSync(path.join(source, name), 'utf8').match(/[^\n -~]/g), name).toBeNull();
    }
  });

  it('are inside of their picture, and do not touch each other', () => {
    const cells = FACES.flatMap((face) => Object.values(LETTERS[face].letters).filter(([, , wide]) => wide > 0).map(([x, y, wide]) => ({ x, y, wide, high: LETTERS[face].line })));
    for (const { x, y, wide, high } of cells) {
      expect(x + wide).toBeLessThanOrEqual(SHEET.wide);
      expect(y + high).toBeLessThanOrEqual(SHEET.high);
    }
    cells.forEach((a, i) => {
      for (const b of cells.slice(i + 1)) expect(a.x < b.x + b.wide && b.x < a.x + a.wide && a.y < b.y + b.high && b.y < a.y + a.high).toBe(false);
    });
  });

  it('do not jump about while a number counts', () => {
    for (const face of FACES) {
      expect(wideOf('11.111', 20, face, true)).toBeCloseTo(wideOf('38.904', 20, face, true), 5);
      const starts = ['17.100', '28.499'].map((text) => {
        const at: number[] = [];
        lay(text, face, true, ([, , , , step], x) => at.push(x + step / 2));
        return at;
      });
      // The middle of a digit stays where it is.
      starts[0]!.forEach((x, i) => expect(x).toBeCloseTo(starts[1]![i]!, 5));
    }
  });
});
