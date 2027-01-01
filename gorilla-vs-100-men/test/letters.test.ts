/** The letters of the game are a picture: what is not on it cannot be written. */
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { lay, wideOf } from '../src/ui/lay';
import { LETTERS, MARKS, SHEET, type Face } from '../src/ui/letters';

const source = path.join(import.meta.dirname, '..', 'src');
const FACES: readonly Face[] = ['plain', 'heavy'];
const read = (name: string): string => readFileSync(path.join(source, name), 'utf8');

describe('the letters', () => {
  it('are there for everything that is written with them', () => {
    for (let code = 32; code < 127; code += 1) expect(LETTERS.plain.letters).toHaveProperty([String.fromCharCode(code)]);
    for (const letter of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 !,.:+-/\'') expect(LETTERS.heavy.letters).toHaveProperty([letter]);
    // So nothing else may stand in the words of the panels and of the fight.
    for (const name of ['Game.tsx', 'render/dash.ts', 'sim/profile.ts', ...readdirSync(path.join(source, 'ui')).filter((file) => file !== 'letters.ts').map((file) => `ui/${file}`)]) expect(read(name).match(/[^\n -~]/g), name).toBeNull();
    // And what is large has no small letters.
    const loud = [...read('Game.tsx').matchAll(/\bsay\([^\n]*/g), ...read('render/dash.ts').matchAll(/[^\n]*'heavy'[^\n]*/g), ...['Result', 'Title', 'Hello'].flatMap((name) => [...read(`ui/${name}.tsx`).matchAll(/<Word [^\n]*face="heavy"[^\n]*/g)])].flatMap(([line]) => [...line.matchAll(/(?:text="|')([A-Z][^'"]{2,})['"]/g)].map(([, words]) => words!));
    expect(loud).toEqual(expect.arrayContaining(['FIGHT!', 'RAGE!', 'GORILLA WINS', 'THE MEN WIN', 'TAP! TAP! TAP!', 'GORILLA']));
    for (const words of loud) expect([...words].filter((letter) => !(letter in LETTERS.heavy.letters)), words).toEqual([]);
  });

  it('are inside of their picture, and do not touch each other', () => {
    const cells = [
      ...FACES.flatMap((face) => Object.values(LETTERS[face].letters).filter(([, , wide]) => wide > 0).map(([x, y, wide]) => ({ x, y, wide, high: LETTERS[face].line }))),
      ...Object.values(MARKS).map(([x, y, wide, high]) => ({ x, y, wide, high })),
    ];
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
      expect(wideOf('11', 20, face, true)).toBeCloseTo(wideOf('38', 20, face, true), 5);
      const starts = ['17', '28'].map((text) => {
        const at: number[] = [];
        lay(text, face, true, ([, , , , step], x) => at.push(x + step / 2));
        return at;
      });
      // The middle of a digit stays where it is.
      starts[0]!.forEach((x, i) => expect(x).toBeCloseTo(starts[1]![i]!, 5));
    }
  });
});
