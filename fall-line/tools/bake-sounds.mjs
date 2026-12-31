/**
 * Makes every sound of the game out of noise and tones: the skis on the snow, the wind, the people at the finish and the signs.
 *
 *     node tools/bake-sounds.mjs
 *
 * The four that go on (glide, carve, wind, crowd) end where they begin, so they can be repeated.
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

// ---- The four that go on

{
  // Two skis run flat over a hard piste: a hiss, a low rumble, and the chatter of the grooves.
  const long = 2.6;
  const over = 0.5;
  const all = long + over;
  const hiss = filter(filter(noise(all, 1), 'band', 3100, 0.5), 'high', 700);
  const other = filter(noise(all, 4), 'band', 1900, 0.9);
  const rumble = filter(noise(all, 2), 'low', 150, 0.8);
  const chatter = shape(filter(noise(all, 3), 'band', 980, 1.5), (t) => 0.55 + 0.45 * Math.sin(TAU * 41.154 * t) * Math.sin(TAU * 3.077 * t));
  const glide = make(all);
  add(glide, shape(hiss, drift(long, 11, 0.7, 1.1)), 1);
  add(glide, shape(other, drift(long, 12, 0.5, 1.1)), 0.6);
  add(glide, rumble, 1.6);
  add(glide, chatter, 0.6);
  write('glide', round(glide, over), 0.6, 0);
}
{
  // The edges cut into the snow: bright, hard, and in grains.
  const long = 2.2;
  const over = 0.45;
  const all = long + over;
  const cut = filter(noise(all, 21), 'band', drift(long, 23, 2400, 3900), 0.95);
  const grit = crunch(all, 24, 240, 3400);
  const body = filter(noise(all, 25), 'band', 700, 0.9);
  const carve = make(all);
  add(carve, shape(cut, drift(long, 26, 0.6, 1.1, 9)), 1);
  add(carve, grit, 0.8);
  add(carve, body, 0.6);
  write('carve', round(carve, over), 0.7, 0);
}
{
  // Wind at the helmet.
  const long = 3.4;
  const over = 0.7;
  const all = long + over;
  const deep = filter(noise(all, 31), 'band', drift(long, 32, 260, 560, 4), 1.1);
  const whistle = filter(noise(all, 33), 'band', drift(long, 34, 760, 1350, 4), 3.2);
  const wind = make(all);
  add(wind, shape(deep, drift(long, 35, 0.6, 1.1, 4)), 1);
  add(wind, shape(whistle, drift(long, 36, 0.1, 0.6, 5)), 0.4);
  write('wind', round(wind, over), 0.7, 0);
}

/** A cowbell. */
const bell = (freq, phase) => {
  const one = make(0.5);
  for (const [times, loud, long] of [[1, 1, 1], [1.504, 0.8, 0.85], [2.74, 0.4, 0.5], [3.42, 0.3, 0.35]]) add(one, shape(tone(0.5, freq * times, { wave: 'soft', phase }), strike(0.001, 0.085 * long)), loud);
  return filter(one, 'band', freq * 2.1, 0.55);
};
/** Many people who shout at the same time. */
const people = (seconds, seed) => {
  const all = make(seconds);
  for (const [freq, q, loud] of [[620, 2.2, 1], [1080, 2.6, 0.75], [2500, 2, 0.28]]) add(all, filter(noise(seconds, seed + Math.round(freq)), 'band', (t) => freq * (1 + 0.1 * Math.sin(TAU * 0.7 * t + freq)), q), loud);
  return all;
};
{
  // The people at the finish, from far away and then close by.
  const long = 3.2;
  const over = 0.6;
  const all = long + over;
  const crowd = make(all);
  add(crowd, shape(people(all, 7), drift(long, 72, 0.6, 1.1, 6)), 1.2);
  const random = chance(73);
  for (const [freq, beat, loud] of [[560, 0.2, 0.5], [702, 0.16, 0.36], [488, 0.229, 0.4]]) for (let t = 0, i = 0; t < all; t += beat * (0.95 + 0.1 * random()), i += 1) add(crowd, bell(freq * (1 + 0.012 * Math.sin(i)), i), loud * (0.45 + 0.55 * random()) * (i % 2 ? 0.7 : 1), t);
  write('crowd', round(crowd, over), 0.6, 0);
}

// ---- What the racer does

{
  // The wand of the start gives way, and both poles push.
  const go = make(0.95);
  add(go, shape(tone(0.95, 1568, { wave: 'soft' }), (t) => smooth(0, 0.004, t) * (1 - smooth(0.26, 0.4, t))), 0.32);
  add(go, shape(filter(noise(0.2, 71), 'band', 1500, 2.2), strike(0.0008, 0.02)), 2);
  add(go, shape(tone(0.2, (t) => 330 - 700 * t), strike(0.001, 0.03)), 0.9);
  for (const [at, loud, seed] of [[0.07, 1, 74], [0.42, 0.62, 75]]) {
    add(go, shape(crunch(0.4, seed, 420, 2300), swell(0.3, 0.25, 1.3)), loud * 1.2, at);
    add(go, shape(filter(noise(0.4, seed + 5), 'band', 900, 0.7), swell(0.32, 0.3, 1.4)), loud * 0.8, at);
  }
  write('go', go, 0.75);
}
{
  // Off the snow, and the air opens.
  const pop = make(0.6);
  add(pop, shape(tone(0.4, (t) => 60 + 125 * Math.exp(-t / 0.028)), strike(0.002, 0.065)), 0.9);
  add(pop, shape(crunch(0.3, 42, 300, 2600), strike(0.002, 0.05)), 0.8);
  add(pop, shape(filter(noise(0.6, 43), 'band', (t) => 460 + 1900 * smooth(0, 0.3, t), 1.1), swell(0.56, 0.3, 1.4)), 0.85);
  write('pop', pop, 0.75);
}
{
  // New speed after a landing: the wind swells up, and settles again.
  const rush = make(1.1);
  const sweep = (from, to) => (t) => from + (to - from) * smooth(0, 0.3, t) * (1 - 0.6 * smooth(0.35, 1.1, t));
  add(rush, shape(filter(noise(1.1, 121), 'band', sweep(420, 1900), 0.9), swell(1.08, 0.25, 1.5)), 1);
  add(rush, shape(filter(noise(1.1, 122), 'low', sweep(200, 520), 0.8), swell(1.08, 0.3, 1.5)), 0.8);
  write('rush', rush, 0.75);
}
{
  // Snow is pressed together under the skis.
  const land = make(0.5);
  add(land, shape(tone(0.5, (t) => 50 + 85 * Math.exp(-t / 0.035)), strike(0.003, 0.08)), 1);
  add(land, shape(crunch(0.5, 48, 440, 2300), strike(0.003, 0.09)), 1);
  add(land, shape(filter(noise(0.5, 49), 'band', 1000, 0.6), strike(0.004, 0.07)), 0.8);
  // The second ski comes a moment later.
  add(land, shape(crunch(0.3, 47, 420, 2700), strike(0.002, 0.04)), 0.6, 0.035);
  write('land', land, 0.85);
  const heavy = make(0.95);
  add(heavy, shape(tone(0.95, (t) => 38 + 88 * Math.exp(-t / 0.045)), strike(0.003, 0.14)), 1.2);
  add(heavy, shape(crunch(0.95, 50, 520, 1700), strike(0.003, 0.15)), 1.1);
  add(heavy, shape(filter(noise(0.95, 51), 'low', (t) => 3800 * Math.exp(-t / 0.25) + 500, 0.7), strike(0.01, 0.2)), 0.8);
  // The skis knock against each other.
  for (const [at, freq] of [[0.06, 640], [0.13, 560], [0.21, 610]]) add(heavy, shape(filter(noise(0.1, Math.round(freq)), 'band', freq, 5), strike(0.0008, 0.016)), 1.5, at);
  write('heavy', heavy, 0.95);
}
{
  // Over and over, and a cloud of snow.
  const fall = make(1.5);
  [[0, 1], [0.27, 0.75], [0.52, 0.6], [0.83, 0.4]].forEach(([at, loud], i) => {
    add(fall, shape(tone(0.4, (t) => 44 + (80 - i * 9) * Math.exp(-t / 0.035)), strike(0.003, 0.08)), loud, at);
    add(fall, shape(crunch(0.4, 60 + i, 380, 1700 - i * 150), strike(0.003, 0.09)), loud * 0.95, at);
  });
  add(fall, shape(filter(noise(1.5, 66), 'low', (t) => 2600 * Math.exp(-t / 0.7) + 350, 0.6), swell(1.45, 0.14, 1.3)), 0.62);
  write('fall', fall, 0.9);
  const tree = make(1.3);
  add(tree, shape(tone(0.3, (t) => 95 + 210 * Math.exp(-t / 0.014)), strike(0.001, 0.05)), 1.1);
  add(tree, shape(filter(noise(0.3, 67), 'band', 1050, 1.4), strike(0.0008, 0.03)), 1.4);
  add(tree, shape(crunch(0.5, 68, 70, 2600, 2.4), strike(0.004, 0.13)), 1.2, 0.03);
  // The snow comes down from the branches.
  add(tree, shape(crunch(1.1, 69, 330, 3600), swell(1.05, 0.28, 1.4)), 0.4, 0.18);
  write('tree', tree, 0.9);
}

{
  // A trunk goes by within an arm's length. The air is pressed out from between it and the helmet, and the tone drops as it goes.
  const close = make(0.42);
  add(close, shape(filter(noise(0.42, 91), 'band', (t) => 1700 - 1250 * smooth(0.11, 0.3, t), 1.2), swell(0.4, 0.36, 2)), 1.1);
  add(close, shape(filter(noise(0.42, 92), 'low', (t) => 480 - 290 * smooth(0.11, 0.3, t), 0.9), swell(0.41, 0.4, 2)), 1.2);
  write('close', close, 0.75);
  // Branches whip over the jacket, one after the other, a few of them break, and their snow comes down.
  const brush = make(0.95);
  [[0, 1, 2600], [0.045, 0.9, 2100], [0.1, 0.75, 2900], [0.17, 0.5, 2300]].forEach(([at, loud, freq], i) => {
    add(brush, shape(filter(noise(0.2, 95 + i), 'band', freq, 0.9), strike(0.002, 0.03)), loud, at);
    add(brush, shape(crunch(0.2, 105 + i, 160, freq, 2.6), strike(0.001, 0.035)), loud * 1.3, at);
  });
  add(brush, shape(tone(0.3, (t) => 70 + 130 * Math.exp(-t / 0.02)), strike(0.002, 0.06)), 0.8);
  add(brush, shape(crunch(0.8, 109, 300, 3500), swell(0.78, 0.25, 1.4)), 0.4, 0.14);
  write('brush', brush, 0.9);
}

// ---- Signs

const NOTE = (steps) => 440 * 2 ** (steps / 12);
{
  // Down in the ring: two notes for a good landing, three for a perfect one.
  const good = make(0.75);
  [[12, 0], [19, 0.075]].forEach(([steps, at]) => add(good, bar(NOTE(steps), 0.6, 0.18), 1, at));
  write('good', room(good, 0.25, 0.35), 0.6);
  const perfect = make(1);
  [[19, 0], [24, 0.065], [31, 0.13]].forEach(([steps, at]) => add(perfect, bar(NOTE(steps), 0.8, 0.22, [[1, 1, 1], [2, 0.3, 0.7], [3.01, 0.16, 0.4]]), 0.85, at));
  write('perfect', room(perfect, 0.4, 0.4, 9), 0.55);
}
{
  // Over the line: an air horn, cowbells, and all the people.
  const random = chance(77);
  const finish = make(3);
  for (const [freq, beat, from, loud] of [[540, 0.171, 0, 1], [655, 0.149, 0.06, 0.8], [472, 0.196, 0.11, 0.8], [790, 0.137, 0.2, 0.55]]) {
    let i = 0;
    for (let t = from; t < 2.3; t += beat * (0.94 + 0.12 * random())) add(finish, bell(freq * (1 + 0.012 * Math.sin(i)), i), loud * (0.55 + 0.45 * random()) * (1 - smooth(1.5, 2.4, t)) * (i % 2 ? 0.72 : 1), t), (i += 1);
  }
  add(finish, shape(people(3, 0), (t) => swell(2.95, 0.2)(t) * (0.8 + 0.2 * Math.sin(TAU * 5.3 * t) * Math.sin(TAU * 1.9 * t))), 1.7);
  const horn = make(3);
  for (const [at, long] of [[0.02, 0.2], [0.32, 0.85]]) for (const freq of [466, 587, 698]) add(horn, shape(tone(long + 0.1, (t) => freq * (1 - 0.05 * Math.exp(-t / 0.03)), { wave: 'saw' }), (t) => smooth(0, 0.02, t) * (1 - smooth(long - 0.05, long + 0.08, t))), 0.3, at);
  add(finish, filter(filter(horn, 'low', 2600), 'high', 260), 0.95);
  write('finish', room(finish, 0.35, 0.3, 13), 0.75);
}
{
  // The medal lands on the panel.
  const medal = make(1.2);
  [[12, 0], [19, 0.07], [24, 0.14], [28, 0.21]].forEach(([steps, at], i) => add(medal, bar(NOTE(steps), 0.95, 0.24 + i * 0.03), 0.9, at));
  add(medal, shape(tone(0.3, (t) => 90 + 120 * Math.exp(-t / 0.02)), strike(0.001, 0.05)), 0.8);
  add(medal, shape(filter(noise(0.5, 81), 'high', 6000), swell(0.45, 0.2, 2)), 0.08);
  write('medal', room(medal, 0.4, 0.4, 3), 0.65);
  const ui = make(0.09);
  add(ui, shape(tone(0.09, (t) => 520 + 340 * Math.exp(-t / 0.008)), strike(0.001, 0.014)), 1);
  write('ui', ui, 0.45);
}
console.log(`${Math.round(bytes / 1024)} KB`);
