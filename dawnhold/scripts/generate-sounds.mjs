#!/usr/bin/env node
/**
 * Makes the noises of the people and the cues of Dawnhold out of recordings of
 * real people, tools and instruments. The results are committed; run this again
 * only to change them. It needs a Mac with ffmpeg, and downloads the recordings
 * the first time:
 *
 *   node scripts/generate-sounds.mjs [folder for the recordings]
 *
 * Every recording is in the public domain (CC0 1.0). Nobody has to be credited,
 * but this is where they come from.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const assets = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets');
const recordings = path.resolve(process.argv[2] ?? path.join(os.tmpdir(), 'dawnhold-recordings'));

const freesound = (id, user) => `https://cdn.freesound.org/previews/${Math.floor(id / 1000)}/${id}_${user}-hq.mp3`;
const openGameArt = (file) => `https://opengameart.org/sites/default/files/${file}`;
/** VSCO 2 Community Edition, an orchestra by Versilian Studios. */
const orchestra = (file) => `https://raw.githubusercontent.com/sgossner/VSCO-2-CE/master/${encodeURIComponent(file).replaceAll('%2F', '/')}`;

/** Where each recording comes from. With a second value, it is that file in an archive. */
const SOURCES = {
  nonsense: [freesound(396456, 4636847)], // jibberish 1, by jcpartri
  chatter: [freesound(800349, 17223158)], // Female Gibberish, by cloyen
  hmms: [freesound(170767, 377731)], // Hmms various 1, by esperar
  thinking: [freesound(394231, 1847127)], // Hmm reflexion male voice thinking, by daalvinz
  humming: [freesound(646179, 7981764)], // Woman Humming Softly, by MayaTakeda
  // Voice Clip Packs for Visual Novels and RPGs, on OpenGameArt
  laugh: [openGameArt('Free%20Voice%20Clips%20Pack%20-%20Mature%20Female.zip'), '*/laugh.wav'],
  grunts: [freesound(427972, 4687265)], // male grunt, by lipalearning
  axe: [freesound(655325, 13723333)], // chopping wood with axe, by 21100495
  stone: [freesound(184383, 71257)], // Gathering Stone Resources, by qubodup
  hammer: [freesound(204946, 850742)], // Hammering_Wood, by CapsLok
  gallop: [freesound(675420, 2524442)], // Foley horse gallops by; dirt, by craigsmith
  steps: [freesound(353799, 5337613)], // Footsteps_6_Dirt_shoe, by monte32
  longbow: [freesound(394179, 7280678)], // Longbow Release 2, by saturdaysoundguy
  bow: [freesound(536068, 10912485)], // Bow Release Hit, by EminYILDIRIM
  // 20 Sword Sound Effects, by StarNinjas, on OpenGameArt
  clash2: [openGameArt('sword_clash_-_starninjas_0.zip'), '*sword_clash.2.ogg'],
  clash4: [openGameArt('sword_clash_-_starninjas_0.zip'), '*sword_clash.4.ogg'],
  clash8: [openGameArt('sword_clash_-_starninjas_0.zip'), '*sword_clash.8.ogg'],
  // 100 CC0 metal and wood SFX, by rubberduck, on OpenGameArt
  thud: [openGameArt('100-CC0-wood-metal-SFX.zip'), '*wood_hit_09.ogg'],
  timber: [openGameArt('100-CC0-wood-metal-SFX.zip'), '*wood_slam_04.ogg'],
  // 35 wooden cracks/hits/destructions, by Independent.nu, on OpenGameArt
  crack: [openGameArt('independent_nu_ljudbank-wood_crack_hit_destruction.7z'), '*crack03.mp3.flac'],
  rubble: [openGameArt('independent_nu_ljudbank-wood_crack_hit_destruction.7z'), '*impactwood05.mp3.flac'],
  harpD4: [orchestra('Strings/Harp/KSHarp_D4_mf.wav')],
  harpA4: [orchestra('Strings/Harp/KSHarp_A4_mf.wav')],
  harpC5: [orchestra('Strings/Harp/KSHarp_C5_mf.wav')],
  harpE5: [orchestra('Strings/Harp/KSHarp_E5_mf.wav')],
  harpG5: [orchestra('Strings/Harp/KSHarp_G5_mf.wav')],
  // The names of the horn files are an octave too low.
  hornBb2: [orchestra('Brass/F Horn/sus/MOHorn_sus_A#1_v2_1.wav')],
  hornD3: [orchestra('Brass/F Horn/sus/MOHorn_sus_D2_v2_1.wav')],
  hornF3: [orchestra('Brass/F Horn/sus/MOHorn_sus_F2_v2_1.wav')],
  hornA3: [orchestra('Brass/F Horn/sus/MOHorn_sus_A2_v2_1.wav')],
  hornC4: [orchestra('Brass/F Horn/sus/MOHorn_sus_C3_v2_1.wav')],
  timpani: [orchestra('Percussion/Timpani/Timpani3_Hit_v3_rr1_Sum.wav')],
  logF3: [orchestra('VSCO 1 Percussion/varWood/log_drum/slitdrum0_mp_1.wav')],
  logD4: [orchestra('VSCO 1 Percussion/varWood/log_drum/slitdrum3_p_2.wav')],
};

const RATE = 44100;

function recording(name) {
  const [url, member] = SOURCES[name];
  const download = path.join(recordings, decodeURIComponent(url.split('/').at(-1)).replaceAll(' ', '_'));
  if (!existsSync(download)) {
    execFileSync('curl', ['-sfL', '-m', '120', '-o', `${download}.part`, url]);
    renameSync(`${download}.part`, download);
  }
  if (!member) return download;
  const file = path.join(recordings, `${name}${path.extname(member)}`);
  // The archives of a Mac hold a second, hidden file for each file.
  if (!existsSync(file)) writeFileSync(file, execFileSync('tar', ['-xOf', download, '--exclude', '__MACOSX*', member], { maxBuffer: 1 << 28 }));
  return file;
}

/**
 * A piece of a recording. `from` and `to` are in seconds of the recording, `at`
 * is when it sounds, `gain` is in decibels, and `up` is in semitones. `low` and
 * `high` are the frequencies below and above which it is cut. All pieces start
 * at their first sound, so that silence in a recording does not make them late.
 */
function piece(name, { from = 0, to = from + 1, at = 0, gain = 0, up = 0, low = 60, high = 9000, fadeIn = 0.003, fadeOut = 0.04 } = {}) {
  return { name, from, to, at, gain, up, low, high, fadeIn, fadeOut };
}

/** The samples of a piece, with its loudest 50 ms at `gain` decibels. */
function render({ name, from, to, gain, up, low, high, fadeIn, fadeOut }) {
  const filter = [`asetrate=${Math.round(RATE * 2 ** (up / 12))}`, `aresample=${RATE}`, `highpass=f=${low}`, `lowpass=f=${high}`].join(',');
  const raw = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', recording(name), '-ac', '1', '-ar', String(RATE), '-af', `aresample=${RATE},atrim=${from}:${to + 0.2},${filter}`, '-f', 'f32le', '-'],
    { maxBuffer: 1 << 28 },
  );
  const all = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
  const peak = all.reduce((most, x) => Math.max(most, Math.abs(x)), 0);
  const start = Math.max(0, all.findIndex((x) => Math.abs(x) > peak * 0.04) - Math.round(0.004 * RATE));
  const samples = all.slice(start, start + Math.round((to - from) * RATE));
  const scale = 10 ** (gain / 20) / loudness(samples);
  return samples.map((x, i) => x * scale * Math.min(1, i / (fadeIn * RATE)) * Math.min(1, (samples.length - i) / (fadeOut * RATE)));
}

/** How loud the loudest 50 ms are, from 0 to 1. */
function loudness(samples) {
  const size = Math.round(0.05 * RATE);
  let sum = 0;
  let most = 0;
  for (let i = 0; i < samples.length; i += 1) {
    sum += samples[i] ** 2 - (i >= size ? samples[i - size] ** 2 : 0);
    most = Math.max(most, sum);
  }
  return Math.sqrt(most / size);
}

/**
 * Mixes pieces into one sound, and saves it with its loudest 50 ms at `level`
 * decibels: sounds of a kind are then as loud as each other. No peak goes over
 * -2 dB.
 */
function save(file, level, pieces) {
  const parts = pieces.map((one) => [Math.round(one.at * RATE), render(one)]);
  const mix = new Float32Array(Math.max(...parts.map(([start, samples]) => start + samples.length)));
  for (const [start, samples] of parts) samples.forEach((x, i) => (mix[start + i] += x));
  const peak = mix.reduce((most, x) => Math.max(most, Math.abs(x)), 0);
  const scale = Math.min(10 ** (level / 20) / loudness(mix), 10 ** (-2 / 20) / peak);
  const pcm = Buffer.from(mix.map((x) => x * scale).buffer);
  const target = path.join(assets, file);
  // Short sounds stay WAV, which starts at once; the long ones are AAC, which is much smaller.
  const codec = file.endsWith('.wav') ? ['-ar', '22050', '-c:a', 'pcm_s16le'] : ['-c:a', 'aac_at', '-b:a', '56k', '-movflags', '+faststart'];
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(RATE), '-ac', '1', '-i', '-', ...codec, '-fflags', '+bitexact', '-flags:a', '+bitexact', target], { input: pcm });
  console.log(`assets/${file}  ${(mix.length / RATE).toFixed(2)} s  ${(statSync(target).size / 1024).toFixed(1)} KB`);
}

mkdirSync(recordings, { recursive: true });

// ---------------------------------------------------------------------------
// The people. They talk, but not in words. The high end is soft, as from some way off.

const VOICE = { low: 95, high: 5500, fadeIn: 0.03, fadeOut: 0.12 };
save('talk1.m4a', -20, [piece('nonsense', { ...VOICE, from: 0.02, to: 3.2 })]);
save('talk2.m4a', -20, [piece('nonsense', { ...VOICE, from: 3.56, to: 5.86 })]);
save('talk3.m4a', -20, [piece('chatter', { ...VOICE, from: 0.3, to: 3.66 })]);
save('talk4.m4a', -20, [piece('chatter', { ...VOICE, from: 12.32, to: 14.18 })]);
save('hm1.m4a', -22, [piece('hmms', { ...VOICE, from: 8.1, to: 8.88 })]);
save('hm2.m4a', -22, [piece('thinking', { ...VOICE, from: 0.52, to: 1.95 })]);
save('laugh.m4a', -21, [piece('laugh', { ...VOICE, from: 0.05, to: 1.1 })]);
save('hum.m4a', -23, [piece('humming', { ...VOICE, from: 25.05, to: 28.95, fadeIn: 0.08, fadeOut: 0.25 })]);

// Short breaths of effort in a fight, not screams.
const EFFORT = { low: 95, high: 4500, fadeIn: 0.008, fadeOut: 0.08 };
save('effort1.wav', -20, [piece('grunts', { ...EFFORT, from: 0.55, to: 0.95 })]);
save('effort2.wav', -20, [piece('grunts', { ...EFFORT, from: 4.38, to: 4.7 })]);
save('effort3.wav', -20, [piece('grunts', { ...EFFORT, from: 10.34, to: 10.78 })]);
save('effort4.wav', -20, [piece('grunts', { ...EFFORT, from: 14.15, to: 14.58 })]);

// ---------------------------------------------------------------------------
// Tools, feet and hooves

for (const [i, from] of [5.27, 6.33, 9.17].entries()) save(`chop${i + 1}.wav`, -18, [piece('axe', { from, to: from + 0.3, high: 7000, fadeOut: 0.15 })]);
for (const [i, from] of [3.68, 4.5, 5.35].entries()) save(`pick${i + 1}.wav`, -18, [piece('stone', { from, to: from + 0.32, high: 6500, fadeOut: 0.15 })]);
for (const [i, from] of [1.63, 2.01, 7.37, 8.53].entries()) save(`hammer${i + 1}.wav`, -18, [piece('hammer', { from, to: from + 0.24, high: 6000, fadeOut: 0.12 })]);

/** A few people who walk together: nobody steps at exactly the same moment. */
const march = (falls) => falls.map(([from, at, gain, up]) => piece('steps', { from, to: from + 0.36, at, gain, up, low: 70, high: 5000, fadeOut: 0.15 }));
save('march1.wav', -20, march([[0.3, 0, 0, -3], [2.26, 0.035, -4, -5], [1.3, 0.27, -1, -4], [3.18, 0.31, -5, -2]]));
save('march2.wav', -20, march([[4.16, 0, 0, -4], [1.3, 0.04, -5, -2], [5.12, 0.26, -1, -3], [0.3, 0.31, -4, -5]]));
for (const [i, from] of [4.66, 8.96, 9.32].entries()) save(`hooves${i + 1}.wav`, -20, [piece('gallop', { from, to: from + 0.62, low: 70, high: 5000, fadeIn: 0.01, fadeOut: 0.15 })]);

// ---------------------------------------------------------------------------
// The cues. Taps on a log drum for what the player does, a harp for good news and
// horns for what matters. They are in D, like the theme.

const log = (at, up, gain = 0, high = 5000) => piece('logD4', { to: 0.16, at, up, gain, high, fadeOut: 0.08 });
save('select.wav', -24, [log(0, 12)]);
save('order.wav', -22, [log(0, 7, -3), log(0.07, 12)]);
save('deny.wav', -21, [0, 0.12].map((at) => piece('logF3', { to: 0.18, at, up: -3, high: 1400, fadeOut: 0.08 })));
save('attack.wav', -19, [
  ...[0, 0.13].map((at) => piece('logF3', { to: 0.18, at, up: -3, fadeOut: 0.08 })),
  piece('timpani', { to: 0.55, at: 0.13, up: 0.7, gain: -2, high: 3000, fadeOut: 0.35 }),
]);
save('place.wav', -18, [piece('timber', { to: 0.35, high: 4000, fadeOut: 0.15 }), piece('steps', { from: 2.26, to: 2.6, at: 0.03, up: -5, gain: -8, high: 4000, fadeOut: 0.15 })]);

const harp = (name, at, gain = 0, up = 0, seconds = 1.1) => piece(name, { to: seconds, at, up, gain, fadeOut: seconds * 0.7 });
save('ready.m4a', -20, [harp('harpA4', 0, -2), harp('harpC5', 0.11, 0, 2)]);
save('built.m4a', -19, [harp('harpD4', 0), harp('harpA4', 0.1), harp('harpC5', 0.2, 0, 2, 1.4)]);
save('upgrade.m4a', -19, [harp('harpA4', 0), harp('harpC5', 0.09, 0, 2), harp('harpE5', 0.18), harp('harpG5', 0.27, 0, 2, 1.5)]);

const horn = (name, at, seconds, gain = 0, up = 0) => piece(name, { to: seconds, at, up, gain, high: 5000, fadeIn: 0.02, fadeOut: Math.min(0.5, seconds * 0.45) });
const drum = (at, gain = -3) => piece('timpani', { to: 1.6, at, up: 0.7, gain, high: 3000, fadeOut: 1 });
save('alarm.m4a', -18, [horn('hornD3', 0, 0.5, -3), horn('hornA3', 0, 0.5), horn('hornD3', 0.55, 1, -3), horn('hornA3', 0.55, 1)]);
save('era.m4a', -18, [
  horn('hornD3', 0, 0.5), horn('hornA3', 0.36, 0.5), drum(0.72),
  horn('hornD3', 0.72, 1.9, -3), horn('hornA3', 0.72, 1.9, -3), horn('hornC4', 0.72, 1.9, 0, 2),
  harp('harpD4', 0.95, -8), harp('harpA4', 1.05, -8), harp('harpC5', 1.15, -8, 2), harp('harpG5', 1.25, -9, 2, 1.4),
]);
save('win.m4a', -17, [
  horn('hornA3', 0, 0.42), horn('hornC4', 0.34, 0.42, 0, 2), horn('hornC4', 0.68, 0.5, 0, 4), drum(1.08),
  horn('hornD3', 1.08, 2.4, -3), horn('hornA3', 1.08, 2.4, -3), horn('hornC4', 1.08, 2.4, -3, 2), horn('hornC4', 1.08, 2.4, -1, 6),
  harp('harpD4', 1.3, -8), harp('harpA4', 1.4, -8), harp('harpC5', 1.5, -8, 2), harp('harpE5', 1.6, -9, 2), harp('harpG5', 1.7, -9, 2, 1.7),
]);
save('lose.m4a', -18, [
  horn('hornA3', 0, 0.62), horn('hornF3', 0.52, 0.62, 0, 2), horn('hornF3', 1.04, 0.62), drum(1.6, -5),
  horn('hornD3', 1.6, 2.1), horn('hornBb2', 1.6, 2.1, -3, -1),
]);

/** Steel, with the edge off, on something heavy. */
const hit = (name, up) => [piece(name, { from: 0, to: 0.7, up, gain: -5, low: 250, high: 4200, fadeOut: 0.45 }), piece('thud', { to: 0.25, high: 3000, fadeOut: 0.12 })];
save('hit1.wav', -20, hit('clash2', -2));
save('hit2.wav', -20, hit('clash4', -3));
save('hit3.wav', -20, hit('clash8', -2));
save('shot1.wav', -21, [piece('longbow', { to: 0.28, high: 6000, fadeOut: 0.12 })]);
save('shot2.wav', -21, [piece('bow', { to: 0.22, high: 6000, fadeOut: 0.1 })]);

/** A cannon: a crack, a deep boom under it, and the rumble that it leaves. The small speaker of a phone plays little of the boom, so the crack is loud. */
const cannon = (up) => [
  piece('crack', { from: 0.1, to: 0.45, up: up - 5, gain: 3, low: 200, high: 4500, fadeOut: 0.3 }),
  piece('timpani', { to: 1, up: up - 9, gain: 0, low: 35, high: 1200, fadeOut: 0.8 }),
  piece('rubble', { from: 0.1, to: 1, up: up - 7, at: 0.05, gain: 0, low: 150, high: 2500, fadeOut: 0.7 }),
];
save('cannon1.wav', -17, cannon(0));
save('cannon2.wav', -17, cannon(-1.5));

save('fall.m4a', -18, [piece('crack', { from: 0.1, to: 1.5, high: 6000, gain: -4, fadeOut: 0.6 }), piece('rubble', { from: 0.1, to: 2, at: 0.35, high: 4500, fadeOut: 1.2 })]);
