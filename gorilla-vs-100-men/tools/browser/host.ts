/** A stand-in for the Wylnn app around the game: saved data, sound, pause and the list of players, all in this browser. */
import type { ComponentType } from 'react';

interface Entry {
  name: string;
  result: Record<string, number>;
}
type Listener = () => void;

const query = new URLSearchParams(location.search);
const assets = (globalThis as unknown as Record<symbol, { httpServerLocation: string; name: string; type: string }[]>);
const uriOf = (source: unknown): string | null => {
  if (typeof source === 'string') return source;
  const entry = assets[Symbol.for('react-native-web.AssetRegistry')]?.[Number(source) - 1];
  return entry ? `${entry.httpServerLocation}/${entry.name}.${entry.type}` : null;
};

const listeners = new Map<string, Set<Listener>>();
let paused = false;
/** Insets like those of a phone in landscape: `?insets=59,0,59,21`. */
const [left = 0, top = 0, right = 0, bottom = 0] = (query.get('insets') ?? '').split(',').map(Number).map((value) => value || 0);
export const insets = { left, top, right, bottom };

const key = (name: string): string => `gorilla:${name}`;
const sounds = new Map<string, HTMLAudioElement>();
const mute = query.has('mute');
const board: Entry[] = JSON.parse(localStorage.getItem('board') ?? '[]');
const better = (a: Entry, b: Entry): number => b.result.men! - a.result.men! || a.result.millis! - b.result.millis!;
const placed = () => board.sort(better).map((entry, index) => ({ rank: index + 1, name: entry.name, you: entry.name === 'You', result: entry.result, total: null }));

const calls: Record<string, (...all: never[]) => unknown> = {
  'storage.get': (name: string) => JSON.parse(localStorage.getItem(key(name)) ?? 'null'),
  'storage.set': (name: string, value: unknown) => localStorage.setItem(key(name), JSON.stringify(value)),
  'storage.remove': (name: string) => localStorage.removeItem(key(name)),
  'storage.keys': () => Object.keys(localStorage).filter((name) => name.startsWith('gorilla:')).map((name) => name.slice(8)),
  'storage.clear': () => localStorage.clear(),
  'audio.play': ({ id, uri, volume, loop }: { id: string; uri: string; volume: number; loop: boolean }) => {
    if (mute) return;
    const sound = new Audio(uri);
    sound.volume = volume;
    sound.loop = loop;
    sounds.set(id, sound);
    sound.onended = () => sounds.delete(id);
    void sound.play().catch(() => sounds.delete(id));
  },
  'audio.stop': (id: string) => {
    sounds.get(id)?.pause();
    sounds.delete(id);
  },
  'audio.stopAll': () => {
    for (const sound of sounds.values()) sound.pause();
    sounds.clear();
  },
  'leaderboards.player': () => ({ name: 'You' }),
  'leaderboards.join': () => ({ name: 'You' }),
  'leaderboards.start': () => `run-${Date.now()}`,
  'leaderboards.submit': (_run: string, result: Record<string, number>) => {
    const mine = board.find((entry) => entry.name === 'You');
    const next = { name: 'You', result };
    if (!mine) board.push(next);
    else if (better(next, mine) < 0) mine.result = result;
    localStorage.setItem('board', JSON.stringify(board));
    const all = placed();
    const at = all.findIndex((entry) => entry.you);
    return { boards: { toughest: { rank: at + 1, around: all.slice(Math.max(0, at - 1), at + 2) } } };
  },
  'leaderboards.top': () => {
    const all = placed();
    return { entries: all.slice(0, 10), you: all.find((entry) => entry.you) ?? null, around: [] };
  },
};

/** Puts the stand-in where the SDK looks for it. `mount` gets the game's component. */
export function installHost(mount: (component: ComponentType) => void): void {
  (globalThis as Record<string, unknown>).__wylnnHostDriver = {
    info: () => ({ id: 'gorilla-vs-100-men', name: '100 Men vs Gorilla', version: '1.0.0' }),
    insets: () => insets,
    paused: () => paused,
    call: async (method: string, args: never[]) => calls[method]?.(...args) ?? null,
    on(event: string, listener: Listener) {
      const all = listeners.get(event) ?? listeners.set(event, new Set()).get(event)!;
      all.add(listener);
      return () => all.delete(listener);
    },
    resolveAsset: uriOf,
    readAsset: async (source: number) => (await fetch(uriOf(source)!)).arrayBuffer(),
    registerGame: mount,
  };
}

export function setPaused(value: boolean): void {
  if (paused === value) return;
  paused = value;
  for (const listener of listeners.get(value ? 'pause' : 'resume') ?? []) listener();
  for (const sound of sounds.values()) value ? sound.pause() : void sound.play().catch(() => {});
}
export const isPaused = (): boolean => paused;
