/**
 * Makes every sound of the game out of noise and tones: the board on the snow, the wind, bells and signs.
 *
 *     node tools/bake-sounds.mjs
 *
 * The three that go on for as long as the ride does (glide, carve, wind) end where they begin, so they can be repeated.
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

// ---- The three that go on

{
  // The board runs flat over the grooves of the piste: a soft hiss with a low rumble under it.
  const long = 2.6;
  const over = 0.5;
  const all = long + over;
  const hiss = filter(filter(noise(all, 1), 'band', 2600, 0.5), 'high', 500);
  const wobble = drift(long, 11, 0.72, 1.1);
  const rumble = filter(noise(all, 2), 'low', 170, 0.8);
  const grooves = shape(filter(noise(all, 3), 'band', 850, 1.4), (t) => 0.6 + 0.4 * Math.sin(TAU * 34.615 * t));
  const glide = make(all);
  add(glide, shape(hiss, wobble), 1);
  add(glide, rumble, 1.7);
  add(glide, grooves, 0.55);
  write('glide', round(glide, over), 0.6, 0);
}
{
  // The edge cuts: harder, brighter, and in grains.
  const long = 2.2;
  const over = 0.45;
  const all = long + over;
  const cut = filter(noise(all, 21), 'band', drift(long, 23, 2100, 3300), 0.9);
  const grit = crunch(all, 24, 210, 3000);
  const body = filter(noise(all, 25), 'band', 620, 0.9);
  const carve = make(all);
  add(carve, shape(cut, drift(long, 26, 0.6, 1.1, 9)), 1);
  add(carve, grit, 0.75);
  add(carve, body, 0.7);
  write('carve', round(carve, over), 0.7, 0);
}
{
  // Wind at the ears.
  const long = 3.4;
  const over = 0.7;
  const all = long + over;
  const deep = filter(noise(all, 31), 'band', drift(long, 32, 240, 520, 4), 1.1);
  const whistle = filter(noise(all, 33), 'band', drift(long, 34, 700, 1250, 4), 3.2);
  const wind = make(all);
  add(wind, shape(deep, drift(long, 35, 0.6, 1.1, 4)), 1);
  add(wind, shape(whistle, drift(long, 36, 0.1, 0.6, 5)), 0.4);
  write('wind', round(wind, over), 0.7, 0);
}

// ---- What the board does

{
  const pop = make(0.3);
  add(pop, shape(tone(0.3, (t) => 62 + 130 * Math.exp(-t / 0.028)), strike(0.002, 0.06)), 1);
  add(pop, shape(filter(noise(0.3, 41), 'band', 1500, 0.8), strike(0.001, 0.03)), 0.9);
  add(pop, shape(crunch(0.3, 42, 260, 2600), strike(0.002, 0.05)), 0.8);
  write('pop', pop, 0.8);
}
{
  // Off the lip, and the air opens.
  const lift = make(0.75);
  add(lift, shape(filter(noise(0.75, 43), 'band', (t) => 420 + 1900 * smooth(0, 0.34, t), 1.1), swell(0.7, 0.34, 1.4)), 1);
  add(lift, shape(tone(0.4, (t) => 58 + 100 * Math.exp(-t / 0.03)), strike(0.002, 0.07)), 0.55);
  write('lift', lift, 0.75);
}
{
  const flip = make(0.6);
  add(flip, shape(filter(noise(0.6, 45), 'band', (t) => 330 + 900 * Math.sin(Math.PI * clamp(t / 0.55, 0, 1)) ** 1.5, 1.7), swell(0.58, 0.45, 1.5)), 1);
  write('flip', flip, 0.7);
  const spin = make(0.44);
  add(spin, shape(filter(noise(0.44, 46), 'band', (t) => 620 + 1500 * Math.sin(Math.PI * clamp(t / 0.4, 0, 1)), 2), swell(0.42, 0.4, 1.6)), 1);
  write('spin', spin, 0.6);
}
{
  const grab = make(0.16);
  add(grab, shape(tone(0.16, (t) => 210 + 160 * Math.exp(-t / 0.01)), strike(0.001, 0.022)), 1);
  add(grab, shape(filter(noise(0.16, 47), 'band', 1300, 1), strike(0.0008, 0.014)), 1.3);
  write('grab', grab, 0.7);
}
{
  // Snow is pressed together under the board.
  const land = make(0.5);
  add(land, shape(tone(0.5, (t) => 48 + 85 * Math.exp(-t / 0.035)), strike(0.003, 0.085)), 1);
  add(land, shape(crunch(0.5, 48, 420, 2100), strike(0.003, 0.09)), 1);
  add(land, shape(filter(noise(0.5, 49), 'band', 900, 0.6), strike(0.004, 0.07)), 0.8);
  write('land', land, 0.85);
  const heavy = make(0.95);
  add(heavy, shape(tone(0.95, (t) => 38 + 88 * Math.exp(-t / 0.045)), strike(0.003, 0.14)), 1.2);
  add(heavy, shape(crunch(0.95, 50, 520, 1700), strike(0.003, 0.15)), 1.1);
  add(heavy, shape(filter(noise(0.95, 51), 'low', (t) => 3800 * Math.exp(-t / 0.25) + 500, 0.7), strike(0.01, 0.2)), 0.8);
  write('heavy', heavy, 0.95);
}
{
  const shaky = make(0.6);
  add(shaky, shape(filter(noise(0.6, 52), 'band', (t) => 1500 + 700 * Math.sin(TAU * 9 * t), 1.6), (t) => swell(0.58, 0.2)(t) * (0.55 + 0.45 * Math.sin(TAU * 9 * t))), 1);
  add(shaky, shape(crunch(0.6, 53, 240, 1900), strike(0.004, 0.16)), 0.7);
  write('shaky', shaky, 0.65);
}
{
  // Over and over, and a cloud of powder.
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

// ---- Signs

const NOTE = (steps) => 440 * 2 ** (steps / 12);
// A gate rings a little higher with each good thing in a row.
[0, 2, 4, 7, 9, 12].forEach((steps, i) => {
  const gate = make(0.55);
  add(gate, bar(NOTE(15 + steps), 0.55, 0.15), 1);
  add(gate, bar(NOTE(27 + steps), 0.55, 0.07), 0.28);
  write(`gate${i + 1}`, gate, 0.6);
});
{
  const miss = make(0.3);
  add(miss, shape(tone(0.3, (t) => 190 - 60 * smooth(0, 0.14, t), { wave: 'soft' }), strike(0.004, 0.06)), 1);
  write('miss', filter(miss, 'low', 900), 0.55);
}
{
  const trick = make(0.75);
  [[12, 0], [19, 0.075]].forEach(([steps, at]) => add(trick, bar(NOTE(steps), 0.6, 0.18), 1, at));
  write('trick', room(trick, 0.25, 0.35), 0.62);
  const big = make(1.3);
  [[7, 0], [12, 0.07], [16, 0.14], [19, 0.21], [24, 0.28]].forEach(([steps, at], i) => add(big, bar(NOTE(steps), 1, 0.26 + i * 0.03), 1, at));
  [0, 7, 12].forEach((steps) => add(big, shape(filter(tone(1.1, NOTE(steps - 12), { wave: 'saw' }), 'low', (t) => 400 + 1600 * Math.exp(-t / 0.3)), (t) => strike(0.02, 0.3)(t) * (1 - smooth(0.7, 1.08, t))), 0.16, 0.05));
  write('big', room(big, 0.4, 0.4), 0.7);
  const perfect = make(1);
  [[24, 0], [28, 0.05], [31, 0.1], [36, 0.16]].forEach(([steps, at]) => add(perfect, bar(NOTE(steps), 0.8, 0.2, [[1, 1, 1], [2, 0.3, 0.7], [3.01, 0.16, 0.4]]), 0.8, at));
  write('perfect', room(perfect, 0.4, 0.4, 9), 0.5);
  const flow = make(0.6);
  [12, 16, 19, 24].forEach((steps, i) => add(flow, shape(tone(0.22, NOTE(steps), { wave: 'soft' }), strike(0.004, 0.05)), 0.8, i * 0.045));
  write('flow', room(filter(flow, 'low', 4200), 0.25, 0.3), 0.5);
}
{
  // The start: two low beeps and a high one, as at a ski race.
  const beep = make(0.16);
  add(beep, shape(tone(0.16, 880, { wave: 'soft' }), (t) => smooth(0, 0.004, t) * (1 - smooth(0.11, 0.16, t))), 1);
  write('beep', beep, 0.5);
  const go = make(0.5);
  add(go, shape(tone(0.5, 1760, { wave: 'soft' }), (t) => smooth(0, 0.004, t) * (1 - smooth(0.32, 0.48, t))), 0.8);
  add(go, shape(filter(noise(0.2, 71), 'band', 750, 1.8), strike(0.001, 0.03)), 1.4);
  write('go', go, 0.6);
}
{
  // Cowbells, and the people at the finish.
  const random = chance(77);
  const finish = make(2.8);
  const bell = (freq, seed) => {
    const one = make(0.5);
    for (const [times, loud, long] of [[1, 1, 1], [1.504, 0.8, 0.85], [2.74, 0.4, 0.5], [3.42, 0.3, 0.35]]) add(one, shape(tone(0.5, freq * times, { wave: 'soft', phase: seed }), strike(0.001, 0.085 * long)), loud);
    return filter(one, 'band', freq * 2.1, 0.55);
  };
  for (const [freq, beat, from, loud] of [[540, 0.171, 0, 1], [655, 0.149, 0.06, 0.8], [472, 0.196, 0.11, 0.8], [790, 0.137, 0.2, 0.55]]) {
    let i = 0;
    for (let t = from; t < 2.1; t += beat * (0.94 + 0.12 * random())) add(finish, bell(freq * (1 + 0.012 * Math.sin(i)), i), loud * (0.55 + 0.45 * random()) * (1 - smooth(1.3, 2.2, t)) * (i % 2 ? 0.72 : 1), t), (i += 1);
  }
  const crowd = make(2.8);
  for (const [freq, q, loud] of [[620, 2.2, 1], [1080, 2.6, 0.75], [2500, 2, 0.28]]) add(crowd, filter(noise(2.8, Math.round(freq)), 'band', (t) => freq * (1 + 0.1 * Math.sin(TAU * 0.7 * t + freq)), q), loud);
  add(finish, shape(crowd, (t) => swell(2.75, 0.22)(t) * (0.8 + 0.2 * Math.sin(TAU * 5.3 * t) * Math.sin(TAU * 1.9 * t))), 1.5);
  write('finish', room(finish, 0.35, 0.3, 13), 0.75);
}
{
  const ui = make(0.09);
  add(ui, shape(tone(0.09, (t) => 520 + 340 * Math.exp(-t / 0.008)), strike(0.001, 0.014)), 1);
  write('ui', ui, 0.45);
  const star = make(1);
  [[19, 0], [24, 0.06], [31, 0.13]].forEach(([steps, at]) => add(star, bar(NOTE(steps), 0.8, 0.24), 0.9, at));
  add(star, shape(filter(noise(0.5, 81), 'high', 6000), swell(0.45, 0.2, 2)), 0.08);
  write('star', room(star, 0.4, 0.4, 3), 0.6);
}
console.log(`${Math.round(bytes / 1024)} KB`);
