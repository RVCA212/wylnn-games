/** What Wylnn asks of a game's files, checked before the pack is built. The numbers are the platform's own limits. */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..');
const MB = 1024 * 1024;
const game = JSON.parse(readFileSync(join(ROOT, 'wylnn.json'), 'utf8')) as { icon: string; cover: string; name: string; tagline: string; description: string; entry: string };

/** Every file in a folder and in the folders in it. */
function files(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((it) => (it.isDirectory() ? files(join(folder, it.name)) : [join(folder, it.name)]));
}
const assets = files(join(ROOT, 'assets')).map((file) => ({ name: relative(ROOT, file), size: statSync(file).size }));
const code = files(join(ROOT, 'src')).map((file) => ({ name: relative(ROOT, file), text: readFileSync(file, 'utf8') }));
const shop = [game.icon, game.cover].map((name) => name.replace('./', ''));

/** How large a picture is, from the first bytes of its file. */
function measure(name: string): [number, number] {
  const data = readFileSync(join(ROOT, name));
  if (data.readUInt32BE(0) === 0x89504e47) return [data.readUInt32BE(16), data.readUInt32BE(20)];
  let at = 2;
  while (at < data.length) {
    const kind = data[at + 1]!;
    if (kind >= 0xc0 && kind <= 0xc3) return [data.readUInt16BE(at + 7), data.readUInt16BE(at + 5)];
    at += 2 + data.readUInt16BE(at + 2);
  }
  throw new Error(`${name} is not a picture`);
}

describe('files', () => {
  it('fit into a pack', () => {
    const own = assets.filter(({ name }) => !shop.includes(name));
    expect(own.reduce((sum, { size }) => sum + size, 0)).toBeLessThan(16 * MB);
    for (const { name, size } of own) expect(size, name).toBeLessThan(5 * MB);
    for (const { name } of assets) expect(name).toMatch(/\.(png|jpe?g|mp3|wav|m4a|ttf|otf|glb)$/);
  });

  it('are all used, and none is missing', () => {
    const used = new Set(code.flatMap(({ text }) => [...text.matchAll(/^import \w+ from '([^']*\/assets\/[^']+)';$/gm)].map((found) => found[1]!.replace(/^(\.\.\/)+/, ''))));
    const there = assets.map(({ name }) => name).filter((name) => !shop.includes(name));
    expect([...used].sort()).toEqual(there.sort());
  });

  it('has pictures that every phone can load', () => {
    for (const { name } of assets.filter((it) => /\.(png|jpg)$/.test(it.name))) {
      const [wide, high] = measure(name);
      expect(Math.max(wide, high), name).toBeLessThanOrEqual(4096);
    }
  });

  it('has an icon, a cover and a text for the shop window', () => {
    const [icon, cover] = shop as [string, string];
    const [side, other] = measure(icon);
    expect(side).toBe(other);
    expect(side).toBeGreaterThanOrEqual(256);
    expect(side).toBeLessThanOrEqual(1024);
    expect(statSync(join(ROOT, icon)).size).toBeLessThan(1 * MB);
    const [wide, high] = measure(cover);
    expect(wide / high).toBeCloseTo(16 / 9, 2);
    expect(wide).toBeLessThanOrEqual(2048);
    expect(statSync(join(ROOT, cover)).size).toBeLessThan(2 * MB);
    expect(game.name.length).toBeLessThanOrEqual(40);
    expect(game.tagline.length).toBeLessThanOrEqual(80);
    expect(game.description.length).toBeLessThanOrEqual(1000);
    expect(existsSync(join(ROOT, game.entry))).toBe(true);
  });

  it('asks for nothing that the sandbox does not have', () => {
    for (const { name, text } of code) {
      const words = text.match(/\b(fetch|eval|WebSocket|XMLHttpRequest|postMessage|importScripts|WebAssembly|localStorage)\b|\bnew Function\b|https?:\/\//g);
      expect(words, name).toBeNull();
    }
  });
});
