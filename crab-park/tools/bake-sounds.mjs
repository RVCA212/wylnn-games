/**
 * Makes every sound of the game out of noise and tones. What each one is made of comes from `src/audio.js` of Crab Park
 * for the browser, which makes them while it runs. The tools to do it beforehand come from Alpenglow.
 *
 *     node tools/bake-sounds.mjs
 *
 * The five that go on for as long as the ride does end where they begin, so they can be repeated.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const out = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), 'assets/sounds');
const RATE = 24000;
const TAU = Math.PI * 2;

// ---- Tools

/** Chance that is the same every time. */
function chance(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const make = (seconds) => new Float32Array(Math.round(seconds * RATE));
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

function noise(seconds, seed) {
  const random = chance(seed);
  return make(seconds).map(() => random() * 2 - 1);
}

/** A filter that can move while it runs. `freq` and `q` are numbers or functions of the time in seconds. */
function filter(input, kind, freq, q = 0.7) {
  const result = new Float32Array(input.length);
  let low = 0;
  let band = 0;
  const f = typeof freq === 'function' ? freq : () => freq;
  const r = typeof q === 'function' ? q : () => q;
  let g = 0;
  let k = 0;
  for (let i = 0; i < input.length; i += 1) {
    if (i % 32 === 0) {
      g = Math.tan((Math.PI * clamp(f(i / RATE), 20, RATE * 0.46)) / RATE);
      k = 1 / r(i / RATE);
    }
    const a1 = 1 / (1 + g * (g + k));
    const v3 = input[i] - low;
    const v1 = a1 * band + g * a1 * v3;
    const v2 = low + g * v1;
    band = 2 * v1 - band;
    low = 2 * v2 - low;
    result[i] = kind === 'low' ? v2 : kind === 'band' ? v1 * k : input[i] - k * v1 - v2;
  }
  return result;
}

/** Adds `part` into `into` at a time, `gain` times as loud. */
function add(into, part, gain = 1, at = 0) {
  const from = Math.round(at * RATE);
  for (let i = 0; i < part.length && i + from < into.length; i += 1) if (i + from >= 0) into[i + from] += part[i] * gain;
  return into;
}
const shape = (input, envelope) => input.map((x, i) => x * envelope(i / RATE));
/** Up in `rise` seconds, then down to a third every `fall` seconds. */
const strike = (rise, fall) => (t) => smooth(0, rise, t) * Math.exp(-Math.max(0, t - rise) / fall);
const swell = (long, peak = 0.4, power = 1) => (t) => (t < long * peak ? smooth(0, long * peak, t) : 1 - smooth(long * peak, long, t)) ** power;

function tone(seconds, freq, { wave = 'sine', phase = 0 } = {}) {
  const f = typeof freq === 'function' ? freq : () => freq;
  let at = phase;
  return make(seconds).map((_, i) => {
    at += (TAU * f(i / RATE)) / RATE;
    if (wave === 'sine') return Math.sin(at);
    if (wave === 'soft') return Math.tanh(Math.sin(at) * 2.2) * 0.8;
    return ((((at / TAU) % 1) + 1) % 1) * 2 - 1;
  });
}

/** A struck bar: a tone with a few that do not fit it, which die away sooner. */
function bar(freq, seconds, fall, partials = [[1, 1, 1], [2.76, 0.32, 0.45], [5.4, 0.14, 0.25]]) {
  const result = make(seconds);
  for (const [times, loud, long] of partials) add(result, shape(tone(seconds, freq * times), strike(0.002, fall * long)), loud);
  // It is quiet before it ends.
  return shape(result, (t) => 1 - smooth(seconds * 0.7, seconds, t));
}

/** Noise in grains: snow that is pressed. `rate` grains a second. */
function crunch(seconds, seed, rate, freq, q = 1.1) {
  const random = chance(seed);
  const result = make(seconds);
  for (let t = 0; t < seconds; t += (-Math.log(1 - random() * 0.999) / rate)) {
    const long = 0.004 + 0.016 * random();
    const grain = shape(noise(long * 3, Math.floor(random() * 1e9)), strike(0.0006, long * 0.6));
    add(result, filter(grain, 'band', freq * (0.6 + 0.9 * random()), q), 0.35 + 0.65 * random() ** 2, t);
  }
  return result;
}

/** A soft room round a dry sound. */
function room(input, tail, wet, seed = 5) {
  const result = make(input.length / RATE + tail);
  add(result, input);
  const random = chance(seed);
  for (let i = 0; i < 26; i += 1) {
    const at = 0.013 + tail * 0.75 * random() ** 1.6;
    add(result, input, wet * Math.exp(-at / (tail * 0.32)) * (random() > 0.5 ? 1 : -1) * 0.5, at);
  }
  return filter(result, 'low', 9000);
}

/** Lets a sound end where it begins: its last part fades into what comes before its start. */
function round(input, over) {
  const n = Math.round(over * RATE);
  const long = input.length - n;
  const result = input.slice(0, long);
  for (let i = 0; i < n; i += 1) {
    const t = i / n;
    result[i] = input[i] * Math.sin((t * Math.PI) / 2) + input[long + i] * Math.cos((t * Math.PI) / 2);
  }
  return result;
}

/** Slow ups and downs that come round again after `seconds`. */
function drift(seconds, seed, from, to, parts = 5) {
  const random = chance(seed);
  const waves = Array.from({ length: parts }, (_, i) => [i + 1, random() * TAU, 1 / (1 + i * 0.6)]);
  const all = waves.reduce((sum, [, , loud]) => sum + loud, 0);
  return (t) => mix(from, to, 0.5 + (0.5 * waves.reduce((sum, [times, phase, loud]) => sum + Math.sin((t / seconds) * TAU * times + phase) * loud, 0)) / all * 1.6);
}

let bytes = 0;
function write(name, input, peak = 0.9, fade = 0.004) {
  const top = input.reduce((most, x) => Math.max(most, Math.abs(x)), 1e-6);
  const data = Buffer.alloc(44 + input.length * 2);
  data.write('RIFF', 0);
  data.writeUInt32LE(36 + input.length * 2, 4);
  data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22);
  data.writeUInt32LE(RATE, 24);
  data.writeUInt32LE(RATE * 2, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write('data', 36);
  data.writeUInt32LE(input.length * 2, 40);
  const end = input.length - 1;
  for (let i = 0; i <= end; i += 1) {
    const edge = fade ? Math.min(1, i / (fade * RATE * 0.1), (end - i) / (fade * RATE)) : 1;
    data.writeInt16LE(Math.round(clamp((input[i] / top) * peak * edge, -1, 1) * 32767), 44 + i * 2);
  }
  writeFileSync(path.join(out, `${name}.wav`), data);
  bytes += data.length;
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

// ---- The five that go on

const goesOn = (name, long, over, peak, paint) => write(name, round(paint(long + over, long), over), peak, 0);
goesOn('wind', 3.4, 0.7, 0.7, (all, long) => {
  const wind = make(all);
  add(wind, shape(filter(noise(all, 31), 'band', drift(long, 32, 300, 640, 4), 0.7), drift(long, 35, 0.6, 1.1, 4)), 1);
  add(wind, shape(filter(noise(all, 33), 'band', drift(long, 34, 850, 1350, 4), 6), drift(long, 36, 0.05, 0.5, 5)), 0.35);
  // Cloth that flaps.
  const beat = Math.round(11 * long) / long;
  add(wind, shape(filter(filter(noise(all, 37), 'low', 1100, 0.5), 'high', 160, 0.5), (t) => Math.max(0, Math.sin(TAU * beat * t)) ** 2), 0.4);
  return wind;
});
goesOn('glide', 2.6, 0.5, 0.6, (all, long) => {
  const glide = make(all);
  add(glide, shape(filter(noise(all, 1), 'band', 3000, 0.5), drift(long, 11, 0.75, 1.1)), 1);
  add(glide, filter(noise(all, 2), 'low', 200, 0.8), 1.3);
  return glide;
});
goesOn('carve', 2.2, 0.45, 0.7, (all, long) => {
  const carve = make(all);
  add(carve, shape(filter(filter(noise(all, 21), 'band', drift(long, 23, 1000, 1700), 0.8), 'high', 380), drift(long, 26, 0.65, 1.1, 9)), 1);
  add(carve, filter(noise(all, 22), 'high', 2600, 0.6), 0.3);
  add(carve, crunch(all, 24, 210, 2600), 0.5);
  return carve;
});
goesOn('powder', 2.4, 0.5, 0.75, (all, long) => {
  const powder = make(all);
  add(powder, shape(filter(noise(all, 27), 'low', 520, 0.6), drift(long, 28, 0.6, 1.1, 7)), 1);
  add(powder, filter(noise(all, 29), 'band', 1900, 0.5), 0.1);
  return powder;
});
goesOn('rail', 2, 0.4, 0.7, (all, long) => {
  // Noise through the tones of the steel.
  const rail = make(all);
  const source = noise(all, 41);
  for (const [freq, q, loud] of [[318, 24, 1], [702, 34, 0.8], [1187, 42, 0.7], [1893, 46, 0.5], [2904, 50, 0.4], [4310, 40, 0.3]]) add(rail, filter(source, 'band', freq * 1.03, q), loud * 2.6);
  add(rail, filter(source, 'high', 2200), 0.16);
  return shape(rail, drift(long, 42, 0.7, 1.1, 8));
});

// ---- Single ones

const burst = (seconds, seed, kind, from, to, fall, q = 0.8) => shape(filter(noise(seconds, seed), kind, (t) => from * (to / from) ** clamp(t / fall / 3, 0, 1), q), strike(0.003, fall));
const thump = (seconds, from, to, fall) => shape(tone(seconds, (t) => to + (from - to) * Math.exp(-t / (fall * 0.6))), strike(0.002, fall));
for (const [name, k] of [['land', 0.35], ['heavy', 1]]) {
  const land = make(0.5 + 0.4 * k);
  const long = land.length / RATE;
  add(land, thump(long, 105 - k * 25, 42, 0.05 + k * 0.05), 0.28 + k * 0.75);
  add(land, burst(long, 48, 'low', 900, 140, 0.05 + k * 0.08), 0.8 + k * 1.6);
  add(land, burst(long, 49, 'band', 2600, 700, 0.03 + k * 0.07), 0.3 + k * 0.6);
  add(land, crunch(long, 50, 380, 1900).map((x, i) => x * strike(0.003, 0.04 + 0.08 * k)(i / RATE)), 0.6);
  add(land, burst(0.1, 51, 'band', 1250, 900, 0.012, 6), 0.4, 0.012);
  write(name, land, 0.75 + 0.2 * k);
}
{
  const pop = make(0.22);
  add(pop, burst(0.22, 52, 'band', 1500, 3200, 0.025), 0.6);
  add(pop, thump(0.22, 140, 72, 0.03), 0.5);
  write('pop', pop, 0.65);
  const grab = make(0.16);
  add(grab, burst(0.16, 53, 'low', 700, 200, 0.02), 1);
  add(grab, thump(0.16, 210, 120, 0.018), 0.5);
  write('grab', grab, 0.7);
  const release = make(0.12);
  add(release, burst(0.12, 54, 'band', 3100, 2100, 0.012, 8), 1.4);
  add(release, thump(0.12, 1420, 960, 0.016), 0.3);
  write('release', release, 0.6);
}
for (const [name, steel] of [['railOn', 1], ['boxOn', 0.4]]) {
  const hit = make(0.95);
  for (const [freq, loud, long] of [[331, 0.24, 0.5], [718, 0.2, 0.42], [1204, 0.15, 0.34], [1931, 0.1, 0.24], [3022, 0.07, 0.16]]) add(hit, shape(tone(0.95, freq), strike(0.002, long * 0.32 * (0.4 + steel * 0.6))), loud * 3 * steel);
  add(hit, burst(0.95, 55, 'band', 2400, 1300, 0.014, 2), 0.9);
  add(hit, thump(0.95, 120, 64, 0.04), 0.8);
  write(name, room(hit, 0.3, 0.3), 0.75);
}
{
  const crash = make(1.3);
  [0, 0.09, 0.27, 0.52].forEach((at, i) => {
    add(crash, thump(0.4, 92 - i * 9, 38, 0.07), 1 - i * 0.18, at);
    add(crash, burst(0.4, 60 + i, 'low', 760, 120, 0.09), 1.5 * (1 - i * 0.2), at);
    add(crash, shape(crunch(0.4, 70 + i, 340, 1700 - i * 150), strike(0.003, 0.08)), 0.7 * (1 - i * 0.15), at);
  });
  add(crash, burst(1.2, 66, 'band', 2000, 500, 0.2), 0.7);
  write('crash', crash, 0.9);
}
const NOTE = (steps) => 440 * 2 ** (steps / 12);
{
  const trick = make(0.6);
  [[12, 0], [19, 0.07]].forEach(([steps, at]) => add(trick, bar(NOTE(steps), 0.5, 0.15), 1, at));
  write('trick', room(trick, 0.25, 0.35), 0.5);
  const best = make(1.1);
  [[7, 0], [12, 0.07], [16, 0.14], [19, 0.21], [24, 0.28]].forEach(([steps, at]) => add(best, bar(NOTE(steps), 0.8, 0.24), 1, at));
  write('best', room(best, 0.35, 0.4), 0.62);
  const ui = make(0.08);
  add(ui, shape(tone(0.08, (t) => 520 + 1500 * t), strike(0.002, 0.014)), 1);
  write('ui', ui, 0.4);
}
console.log(`${Math.round(bytes / 1024)} KB`);
