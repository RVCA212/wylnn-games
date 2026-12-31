/**
 * Builds the park for the game: `assets/park.glb` with its shapes, `assets/tex/light.jpg` with the shadows and the
 * lamps on the snow, and `assets/tex/far-*.jpg` with the mountains round it.
 * Usage: node tools/bake-park.mjs [--shapes]    (needs Python with Pillow; `--shapes` leaves out the pictures)
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Color, Matrix3, Vector3 } from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { PARK } from '../src/core/baner.js';
import { Terrain } from '../src/core/terrain.js';
import { MOODS, lightOf, neutral, sunOf } from '../src/render/moods.ts';
import { PRINTS, SHEET } from '../src/render/prints.ts';
import { LIGHT, UNIT } from '../src/world/sizes.ts';
import { packNumbers } from '../src/world/pack.ts';
import { World } from './park/world.js';

const assets = fileURLToPath(new URL('../assets/', import.meta.url));
const T = new Terrain(PARK);
const world = new World(T);
const { clamp, smooth, lerp } = await import('../src/core/math.js');

// ------------------------------------------------------------------ shapes
/** A piece is one mesh in the game: its corners from `v0` on, its triangles from `i0` on, and where its middle is. */
const pieces = [];
const pos = [];
const more = []; // normal, and one more byte: the dye on snow
const extra = []; // solids: colour and gloss, prints: place on the sheet and colour
const index = [];

function add(kind, p, n, last, idx, ex) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < p.length; i++) { lo[i % 3] = Math.min(lo[i % 3], p[i]); hi[i % 3] = Math.max(hi[i % 3], p[i]); }
  const mid = lo.map((v, k) => Math.round((v + hi[k]) / 2));
  if (p.length / 3 > 65535) throw new Error(`${kind} has too many corners`);
  pieces.push({ kind, v0: pos.length / 3, vn: p.length / 3, i0: index.length, n: idx.length, e0: extra.length, at: mid });
  for (let i = 0; i < p.length; i++) {
    const q = Math.round((p[i] - mid[i % 3]) / UNIT);
    if (Math.abs(q) > 32767) throw new Error(`${kind} is too large`);
    pos.push(q);
  }
  for (let i = 0; i < p.length / 3; i++) more.push(...[0, 1, 2].map((k) => Math.round(clamp(n[i * 3 + k], -1, 1) * 127) & 255), last ? Math.round(clamp(last[i] / 2, 0, 1) * 255) : 0);
  for (const i of idx) index.push(i);
  if (ex) for (const v of ex) extra.push(v);
}

// The snow without the jumps, in fields of 32 metres: fine on the piste, coarse beside it.
const C = 32;
const high = (x, z) => world.high(x, z);
for (let j = -Math.ceil((T.len + 80) / C); j <= 1; j += 2) {
  for (let i = -6; i < 6; i += 1) {
    const step = i >= -1 && i <= 0 ? 1 : i >= -2 && i <= 1 ? 2 : 4;
    const nx = C / step, nz = (2 * C) / step, N = nx + 1, x0 = i * C, z0 = j * C;
    const p = [], n = [], idx = [];
    for (let b = 0; b <= nz; b++) for (let a = 0; a <= nx; a++) {
      const x = x0 + a * step, z = z0 + b * step, e = Math.min(1, step / 2);
      const gx = (high(x + e, z) - high(x - e, z)) / (2 * e), gz = (high(x, z + e) - high(x, z - e)) / (2 * e), l = 1 / Math.hypot(gx, 1, gz);
      p.push(x, high(x, z), z); n.push(-gx * l, l, -gz * l);
    }
    for (let b = 0; b < nz; b++) for (let a = 0; a < nx; a++) { const q = b * N + a; idx.push(q, q + N, q + 1, q + 1, q + N, q + N + 1); }
    // a hem that hangs down closes the gaps to a field with other steps
    const hem = (f, count, flip) => {
      const s = p.length / 3;
      for (let a = 0; a < count; a++) { const v = f(a) * 3; p.push(p[v], p[v + 1] - (step === 4 ? 3 : 0.8), p[v + 2]); n.push(n[v], n[v + 1], n[v + 2]); }
      for (let a = 1; a < count; a++) { const v = f(a), w = f(a - 1), c = s + a; flip ? idx.push(w, v, c - 1, v, c, c - 1) : idx.push(w, c - 1, v, v, c - 1, c); }
    };
    hem((a) => a, N, true); hem((a) => nz * N + a, N, false); hem((a) => a * N, nz + 1, false); hem((a) => a * N + nx, nz + 1, true);
    add('snow', p, n, null, idx);
  }
}

/** The numbers of a mesh, where it stands in the park. */
const placed = (mesh, M = mesh.matrixWorld) => {
  const g = mesh.geometry, a = g.attributes, N3 = new Matrix3().getNormalMatrix(M), v = new Vector3(), p = [], n = [];
  for (let i = 0; i < a.position.count; i++) {
    v.fromBufferAttribute(a.position, i).applyMatrix4(M); p.push(v.x, v.y, v.z);
    v.fromBufferAttribute(a.normal, i).applyMatrix3(N3).normalize(); n.push(v.x, v.y, v.z);
  }
  return { p, n, idx: g.index ? [...g.index.array] : p.filter((_, i) => i % 3 === 0).map((_, i) => i) };
};
world.course.updateMatrixWorld(true);
const solids = new Map(), signs = { p: [], n: [], idx: [], ex: [] };
const uvOn = (name, u, v) => { const [x, y, w, h] = PRINTS[name]; return [(x + u * w) / SHEET[0], (y + v * h) / SHEET[1]].map((q) => Math.round(q * 32767)); };
const append = (to, { p, n, idx }, ex) => { const base = to.p.length / 3; for (const q of p) to.p.push(q); for (const q of n) to.n.push(q); for (const q of idx) to.idx.push(base + q); for (const q of ex) to.ex.push(q); };
let far = null;
world.course.traverse((o) => {
  if (!o.geometry) return;
  const kinds = [].concat(o.material), [{ kind }] = kinds;
  if (kind === 'far') return void (far = o.geometry);
  if (kind === 'ramp' || kind === 'line') {
    const { p, n, idx } = placed(o);
    return add(kind === 'ramp' ? 'jump' : 'line', p, n, [...o.geometry.attributes.dye.array], idx);
  }
  if (kind === 'print') {
    const { p, n, idx } = placed(o), uv = o.geometry.attributes.uv, ex = [];
    for (let i = 0; i < uv.count; i++) ex.push(...uvOn(o.material.name, uv.getX(i), 1 - uv.getY(i)), o.material.color, 0);
    return add('print', p, n, null, idx, ex);
  }
  if (kind === 'picture' || kinds.length > 1) {
    const { p, n, idx } = placed(o), uv = o.geometry.attributes.uv;
    const groups = kinds.length > 1 ? o.geometry.groups : [{ start: 0, count: idx.length, materialIndex: 0 }];
    for (const g of groups) {
      const m = kinds[g.materialIndex], mine = idx.slice(g.start, g.start + g.count), seen = [...new Set(mine)];
      const part = { p: seen.flatMap((i) => p.slice(i * 3, i * 3 + 3)), n: seen.flatMap((i) => n.slice(i * 3, i * 3 + 3)), idx: mine.map((i) => seen.indexOf(i)) };
      if (m.kind === 'picture') append(signs, part, seen.flatMap((i) => [...uvOn(m.name, uv.getX(i), 1 - uv.getY(i)), 0, 0]));
      else solid(part, m);
    }
    return;
  }
  // everything that is not snow: with its colour in its corners
  let g = o.geometry.clone();
  for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
  g = mergeVertices(g, 1e-4);
  const each = o.isInstancedMesh ? o.count : 1, M = o.matrixWorld.clone();
  for (let i = 0; i < each; i++) { if (o.isInstancedMesh) { o.getMatrixAt(i, M); M.premultiply(o.matrixWorld); } solid(placed({ geometry: g }, M), kinds[0]); }
});
function solid({ p, n, idx }, { color, gloss, glow }) {
  // by lengths of 90 metres, so that what is behind the eye is not drawn
  const tint = [...new Color(color).toArray().map((q) => Math.round(q * 32767)), glow ? -32767 : Math.round(gloss * 32767)], lots = new Map();
  for (let i = 0; i < idx.length; i += 3) {
    const key = Math.floor((p[idx[i] * 3 + 2] + p[idx[i + 1] * 3 + 2] + p[idx[i + 2] * 3 + 2]) / 270);
    if (!lots.has(key)) lots.set(key, { p: [], n: [], idx: [], at: new Map() });
    const lot = lots.get(key);
    for (let k = 0; k < 3; k++) {
      const v = idx[i + k];
      if (!lot.at.has(v)) { lot.at.set(v, lot.p.length / 3); lot.p.push(p[v * 3], p[v * 3 + 1], p[v * 3 + 2]); lot.n.push(n[v * 3], n[v * 3 + 1], n[v * 3 + 2]); }
      lot.idx.push(lot.at.get(v));
    }
  }
  for (const [key, lot] of lots) {
    if (!solids.has(key)) solids.set(key, { p: [], n: [], idx: [], ex: [] });
    append(solids.get(key), lot, Array.from({ length: lot.p.length / 3 }, () => tint).flat());
  }
}
for (const s of solids.values()) add('solid', s.p, s.n, null, s.idx, s.ex);
add('sign', signs.p, signs.n, null, signs.idx, signs.ex);

// a chair of the lift
{
  const g = mergeVertices(world.seat.clone(), 1e-4), { p, n, idx } = placed({ geometry: g }, new (await import('three')).Matrix4()), c = new Color(0xff5a1f).toArray().map((q) => Math.round(q * 32767));
  add('chair', p, n, null, idx, p.filter((_, i) => i % 3 === 0).flatMap(() => [...c, 3000]));
}

// ------------------------------------------------------------------ trees
const rnd = ((s) => () => ((s = (s * 16807) % 2147483647) & 0xffff) / 65536)(77);
const tree = ([x, y, z, h, rot, kind]) => [x, y, z, h, kind, (rot / 6.2832) % 1 || rnd()];
const trees = [...world.trees, ...world.forest].flatMap(tree);

// ------------------------------------------------------------------ the mountains
const rings = 90, sec = 220, fp = far.attributes.position, farPos = [], farUv = [], farIdx = [];
for (let r = 0; r < rings; r++) for (let a = 0; a <= sec; a++) {
  const i = r * sec + (a % sec);
  farPos.push(fp.getX(i), fp.getY(i), fp.getZ(i));
  farUv.push(a / sec, r / (rings - 1));
}
for (let r = 0; r < rings - 1; r++) for (let a = 0; a < sec; a++) { const q = r * (sec + 1) + a; farIdx.push(q, q + sec + 1, q + 1, q + 1, q + sec + 1, q + sec + 2); }

const out = packNumbers({
  position: Int16Array.from(pos), more: Uint8Array.from(more), extra: Int16Array.from(extra), index: Uint16Array.from(index),
  trees: Float32Array.from(trees), farPosition: Float32Array.from(farPos), farUv: Float32Array.from(farUv), farIndex: Uint16Array.from(farIdx),
}, { pieces, lift: world.liftLine, trees: trees.length / 6, near: world.trees.length });
writeFileSync(`${assets}park.glb`, out);
const count = {};
for (const q of pieces) { const c = (count[q.kind] ??= [0, 0, 0]); c[0]++; c[1] += q.vn; c[2] += q.n / 3; }
console.log((out.length / 1e6).toFixed(2), 'MB', count);
if (process.argv.includes('--shapes')) process.exit();

// ------------------------------------------------------------------ pictures
const temp = mkdtempSync(join(tmpdir(), 'alpenski-'));
const jpeg = (rgb, w, h, to, quality) => {
  const from = join(temp, 'in.raw');
  writeFileSync(from, rgb);
  execFileSync('python3', ['-c', 'import sys;from PIL import Image;w,h=int(sys.argv[2]),int(sys.argv[3]);Image.frombytes("RGB",(w,h),open(sys.argv[1],"rb").read()).save(sys.argv[4],quality=int(sys.argv[5]),subsampling=0,optimize=True)', from, String(w), String(h), to, String(quality)]);
};
{
  // the snow from above: red is the sun in the morning, green the sun of the evening, blue the lamps
  const { W, H, X0, Z0, CELL } = LIGHT, ground = new Float32Array(W * H), stand = new Float32Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const x = X0 + (i + 0.5) * CELL, z = Z0 - (j + 0.5) * CELL; ground[j * W + i] = Math.max(T.height(x, z), high(x, z)); }
  stand.set(ground);
  for (const [x, y, z, h] of world.trees) {
    const R = h * 0.17;
    for (let j = Math.floor((Z0 - z - R) / CELL); j <= (Z0 - z + R) / CELL; j++) for (let i = Math.floor((x - X0 - R) / CELL); i <= (x - X0 + R) / CELL; i++) {
      if (i < 0 || j < 0 || i >= W || j >= H) continue;
      const d = Math.hypot(X0 + (i + 0.5) * CELL - x, Z0 - (j + 0.5) * CELL - z);
      if (d < R) stand[j * W + i] = Math.max(stand[j * W + i], y + h * (0.12 + 0.88 * (1 - d / R)));
    }
  }
  const at = (x, z) => { const i = Math.floor((x - X0) / CELL), j = Math.floor((Z0 - z) / CELL); return i < 0 || j < 0 || i >= W || j >= H ? -1e9 : stand[j * W + i]; };
  const rgb = Buffer.alloc(W * H * 3);
  for (const [c, mood] of [[0, MOODS[0]], [1, MOODS[1]]]) {
    const [dx, dy, dz] = sunOf(mood), flat = Math.hypot(dx, dz), up = dy / flat, ux = dx / flat, uz = dz / flat, soft = c ? 0.03 : 0.018;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const x = X0 + (i + 0.5) * CELL, z = Z0 - (j + 0.5) * CELL, y = ground[j * W + i] + 0.05;
      let free = 1;
      for (let t = 0.35; t < 90 && free > 0; t += Math.max(0.24, t * 0.03)) free = Math.min(free, 0.5 + (y + up * t - at(x + ux * t, z + uz * t)) / (soft * t + 0.06) / 2);
      rgb[(j * W + i) * 3 + c] = Math.round(clamp(free, 0, 1) * 255);
    }
  }
  const half = T.half, masts = T.masts;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = X0 + (i + 0.5) * CELL, s = -(Z0 - (j + 0.5) * CELL);
    let L = 0;
    for (const m of masts) { const d = Math.sign(m.x); L += Math.exp(-(((x - m.x + d * 17) * 0.034) ** 2) - ((s - m.s - 4) * 0.045) ** 2); }
    rgb[(j * W + i) * 3 + 2] = Math.round(clamp(L * 0.42, 0, 1) * 255);
  }
  void half;
  jpeg(rgb, W, H, `${assets}tex/light.jpg`, 90);
}
{
  const h21 = (x, y) => { let a = (x * 0.1031) % 1, b = (y * 0.1031) % 1, c = a; a = a < 0 ? a + 1 : a; b = b < 0 ? b + 1 : b; c = a; const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33); a += d; b += d; c += d; const f = (a + b) * c; return f - Math.floor(f); };
  const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g); return lerp(lerp(h21(i, j), h21(i + 1, j), f), lerp(h21(i, j + 1), h21(i + 1, j + 1), f), g); };
  const fb = (x, y) => { let s = 0, a = 0.5; for (let i = 0; i < 4; i++) { s += a * vn(x, y); [x, y] = [1.62 * x - 1.18 * y + 11.3, 1.18 * x + 1.62 * y + 11.3]; a *= 0.5; } return s / 0.9375; };
  const W = 2048, H = 640, cz = -(T.len - 20) / 2, eye = [0, -40, cz];
  const pictures = MOODS.map((mood) => ({ mood, l: lightOf(mood), sun: sunOf(mood), rgb: Buffer.alloc(W * H * 3) }));
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const an = ((i + 0.5) / W) * 6.283185, R = 90 * 100 ** ((j + 0.5) / H), x = Math.sin(an) * R, z = cz + Math.cos(an) * R, y = world.farY(x, z), e = Math.max(4, R * 0.012);
    let gx = (world.farY(x + e, z) - world.farY(x - e, z)) / (2 * e), gz = (world.farY(x, z + e) - world.farY(x, z - e)) / (2 * e), l = Math.hypot(gx, 1, gz);
    const up = 1 / l, a = fb(x * 0.0031, z * 0.0031), b = fb((x * 0.7 + z * 0.71) * 0.006 + a, y * 0.021 + a * 2), c = fb(x * 0.034 + a * 3, z * 0.034 + a * 3);
    const snowK = smooth(0.66, 0.75, up + (a - 0.5) * 0.36 + (b - 0.5) * 0.34 + (c - 0.5) * 0.12);
    const wood = smooth(140, 10, y + (a - 0.5) * 260) * smooth(0.62, 0.8, up) * smooth(0.4, 0.56, a + (c - 0.5) * 0.55), tr = R < 1500 ? smooth(0.35, 0.65, vn(x * 0.24, z * 0.24)) : 0.5;
    const rock = [lerp(0.075, 0.21, b), lerp(0.08, 0.2, b), lerp(0.098, 0.2, b)], snow = [0.93, 0.945, 0.97], w0 = [0.045, 0.08, 0.085], w1 = [0.42, 0.48, 0.54];
    const own = [0, 1, 2].map((k) => lerp(lerp(rock[k], snow[k], snowK), lerp(w0[k], w1[k], tr * 0.55), wood * 0.86));
    const q = fb(x * 0.011, z * 0.011), s = 4.5 - 2.5 * snowK;
    let nx = -gx / l - (fb((x + 9) * 0.011, z * 0.011) - q) * s, ny = up, nz = -gz / l - (fb(x * 0.011, (z + 9) * 0.011) - q) * s;
    const m = Math.hypot(nx, ny, nz); nx /= m; ny /= m; nz /= m;
    const way = [x - eye[0], y - eye[1], z - eye[2]], dist = Math.hypot(...way);
    for (const { mood, l: { sunlight, skylight, bounce }, sun, rgb } of pictures) {
      const facing = Math.max(0, nx * sun[0] + ny * sun[1] + nz * sun[2]), f = 1 - Math.exp(-mood.luftD * dist * (mood.night ? 1.6 : 1)), ph = Math.max(0, (way[0] * sun[0] + way[1] * sun[1] + way[2] * sun[2]) / dist);
      const colors = [0, 1, 2].map((k) => {
        const light = own[k] * (sunlight[k] * facing + lerp(bounce[k], skylight[k], ny * 0.5 + 0.5));
        const air = mood.fog[k] + mood.sun[k] * mood.luftG * (0.55 * ph ** 5 + 0.75 * ph ** 26);
        return lerp(light, air, f) * mood.exp;
      });
      neutral(...colors).forEach((v, k) => { v = clamp(v, 0, 1); rgb[(j * W + i) * 3 + k] = Math.round((v < 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055) * 255); });
    }
  }
  for (const { mood, rgb } of pictures) jpeg(rgb, W, H, `${assets}tex/far-${mood.id}.jpg`, 86);
}
