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

/** What is saved. A page inside another page may have to do without, and then it is only kept until it closes. */
export const kept: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> & { names(): string[] } = (() => {
  try {
    const { localStorage: own } = globalThis;
    own.getItem('');
    return { getItem: (name) => own.getItem(name), setItem: (name, value) => own.setItem(name, value), removeItem: (name) => own.removeItem(name), names: () => Object.keys(own) };
  } catch {
    const own = new Map<string, string>();
    return { getItem: (name) => own.get(name) ?? null, setItem: (name, value) => void own.set(name, value), removeItem: (name) => void own.delete(name), names: () => [...own.keys()] };
  }
})();

const key = (name: string): string => `gorilla:${name}`;
const mute = query.has('mute');

// ---- Sound. Web Audio and not `Audio`, which starts late, and whose loudness an iPhone does not let a page choose.

let air: AudioContext | null = null;
const files = new Map<string, Promise<AudioBuffer>>();
const sounds = new Map<string, { source: AudioBufferSourceNode | null; over: boolean }>();
const soundOf = (uri: string): Promise<AudioBuffer> => {
  const found = files.get(uri) ?? fetch(uri).then((answer) => answer.arrayBuffer()).then((bytes) => air!.decodeAudioData(bytes));
  files.set(uri, found);
  return found;
};
/** A page may only make a noise after a click or a key. What goes on round and round waits for that. */
const awake = (): void => {
  if (air && air.state !== 'running' && !paused) void air.resume();
};
for (const event of ['pointerdown', 'pointerup', 'touchend', 'keydown']) addEventListener(event, awake, true);
async function play(id: string, uri: string, volume: number, loop: boolean): Promise<void> {
  air ??= new AudioContext();
  const sound: { source: AudioBufferSourceNode | null; over: boolean } = { source: null, over: false };
  sounds.set(id, sound);
  const buffer = await soundOf(uri);
  // Too late: it was stopped, or nobody can hear it yet.
  if (sound.over || (!loop && air.state !== 'running')) return void sounds.delete(id);
  const source = air.createBufferSource();
  const gain = air.createGain();
  source.buffer = buffer;
  source.loop = loop;
  gain.gain.value = volume;
  source.connect(gain).connect(air.destination);
  source.onended = () => sounds.delete(id);
  sound.source = source;
  source.start();
}
function stop(id: string): void {
  const sound = sounds.get(id);
  if (!sound) return;
  sound.over = true;
  sound.source?.stop();
  sounds.delete(id);
}

// ---- The list of all players, with only one player

const board: Entry[] = JSON.parse(kept.getItem('board') ?? '[]');
const better = (a: Entry, b: Entry): number => b.result.men! - a.result.men! || a.result.millis! - b.result.millis!;
const placed = () => board.sort(better).map((entry, index) => ({ rank: index + 1, name: entry.name, you: entry.name === 'You', result: entry.result, total: null }));

const calls: Record<string, (...all: never[]) => unknown> = {
  'storage.get': (name: string) => JSON.parse(kept.getItem(key(name)) ?? 'null'),
  'storage.set': (name: string, value: unknown) => kept.setItem(key(name), JSON.stringify(value)),
  'storage.remove': (name: string) => kept.removeItem(key(name)),
  'storage.keys': () => kept.names().filter((name) => name.startsWith('gorilla:')).map((name) => name.slice(8)),
  'storage.clear': () => kept.names().forEach((name) => kept.removeItem(name)),
  'audio.play': ({ id, uri, volume, loop }: { id: string; uri: string; volume: number; loop: boolean }) => {
    if (!mute) void play(id, uri, volume, loop).catch(() => sounds.delete(id));
  },
  'audio.stop': stop,
  'audio.stopAll': () => [...sounds.keys()].forEach(stop),
  'leaderboards.player': () => ({ name: 'You' }),
  'leaderboards.join': () => ({ name: 'You' }),
  'leaderboards.start': () => `run-${Date.now()}`,
  'leaderboards.submit': (_run: string, result: Record<string, number>) => {
    const mine = board.find((entry) => entry.name === 'You');
    const next = { name: 'You', result };
    if (!mine) board.push(next);
    else if (better(next, mine) < 0) mine.result = result;
    kept.setItem('board', JSON.stringify(board));
    // Alone one is always the first, so a page of its own does not say so.
    if (globalThis.document.documentElement.dataset.alone) return { boards: {} };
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
    readAsset: async (source: number) => {
      const uri = uriOf(source)!;
      const answer = await fetch(uri);
      // A model that `npm run browser out/` wrote as text.
      return uri.endsWith('.json') ? Uint8Array.from(atob(await answer.json()), (letter) => letter.charCodeAt(0)).buffer : answer.arrayBuffer();
    },
    registerGame: mount,
  };
}

export function setPaused(value: boolean): void {
  if (paused === value) return;
  paused = value;
  for (const listener of listeners.get(value ? 'pause' : 'resume') ?? []) listener();
  void (value ? air?.suspend() : air?.resume())?.catch(() => {});
}
export const isPaused = (): boolean => paused;
