/**
 * The ground of the course on the screen.
 *
 * The heights go to the graphics chip as they are in the file, one for every metre. The ground is drawn as
 * square patches of the same shape: small ones with a corner on every metre near the camera, and ever larger
 * ones with fewer corners farther away. A patch hangs a skirt down from its edges, which hides the gaps
 * between patches of different size.
 *
 * What grows where is not in the shape but in the pictures: how far a spot is from the edge of a fairway, a
 * green or a bunker, how the ground slopes there, and how much sun it gets. So the edges stay sharp from any
 * distance. The marks for aiming and putting are drawn into the ground the same way.
 */
import * as THREE from 'three/webgpu';
import { Fn, attribute, cameraPosition, clamp, cos, dot, float, floor, fract, fwidth, ivec2, length, max, min, mix, normalize, positionWorld, sin, smoothstep, step, texture, textureLoad, uniform, uniformArray, varying, vec2, vec3, vec4 } from 'three/tsl';
import { BEACH_TOP, type Land } from '../course/land';
import { EDGE_REACH, SLOPE_REACH } from '../course/pictures';
import { FIRST_CUT, FRINGE } from '../course/shapes';
import { CUP_RADIUS } from '../sim/ball';
import { air, clock, develop, golferShade, inAir, lit, tone, type Formula } from './look';
import type { Textures } from './textures';

/** A patch has this many squares along each side. */
const SQUARES = 32;
/** The smallest patch is this long, and the largest covers everything. */
const LEAF = 32;
const LEVELS = 8;
const MOST_PATCHES = 420;
/** How many marks, and how many shadows of standing things, the ground can show at once. The golfer has a sharper one: see `look.ts`. */
export const MARKS = 4;
export const CASTS = 1;

/** The heights on the graphics chip, and the formulas that read them. */
export interface Heights {
  /** The height at a whole number of metres east and south of the land's corner. */
  corner(cell: Formula): Formula;
  /** The height at any place on the map, as the ball has it. */
  at(place: Formula): Formula;
}

export function createHeights(land: Land): Heights {
  const { frame, columns, rows, low, step: unit } = land;
  // Two bytes for every height, just as they lie in the file: nothing is copied.
  const bytes = new Uint8Array(land.heights.buffer, land.heights.byteOffset, columns * rows * 2);
  const map = new THREE.DataTexture(bytes, columns, rows, THREE.RGFormat, THREE.UnsignedByteType);
  map.minFilter = map.magFilter = THREE.NearestFilter;
  map.generateMipmaps = false;
  map.needsUpdate = true;
  const corner = (cell: Formula): Formula => {
    const texel: Formula = textureLoad(map, ivec2(clamp(cell, vec2(0, 0), vec2(columns - 1, rows - 1)).add(0.5)));
    return texel.g.mul(255 * 256).add(texel.r.mul(255)).mul(unit).add(low);
  };
  const at: Formula = Fn(([place]: [Formula]) => {
    const cell = place.sub(vec2(frame.x0, frame.z0));
    const base = floor(cell);
    const part = cell.sub(base);
    const north = mix(corner(base), corner(base.add(vec2(1, 0))), part.x);
    const south = mix(corner(base.add(vec2(0, 1))), corner(base.add(vec2(1, 1))), part.x);
    return mix(north, south, part.y);
  });
  return { corner, at };
}

/** One patch: a grid of corners, and a skirt all round. A corner's `y` is 1 on the skirt. */
function patchShape(): THREE.BufferGeometry {
  const position: number[] = [];
  const index: number[] = [];
  const side = SQUARES + 1;
  for (let j = 0; j <= SQUARES; j += 1) for (let i = 0; i <= SQUARES; i += 1) position.push(i, 0, j);
  for (let j = 0; j < SQUARES; j += 1) {
    for (let i = 0; i < SQUARES; i += 1) {
      const a = j * side + i;
      index.push(a, a + side, a + 1, a + 1, a + side, a + side + 1);
    }
  }
  const edges: Array<(k: number) => [number, number]> = [(k) => [k, 0], (k) => [k, SQUARES], (k) => [0, k], (k) => [SQUARES, k]];
  for (const edge of edges) {
    const first = position.length / 3;
    for (let k = 0; k <= SQUARES; k += 1) {
      const [i, j] = edge(k);
      position.push(i, 1, j);
    }
    for (let k = 0; k < SQUARES; k += 1) {
      const [i0, j0] = edge(k);
      const [i1, j1] = edge(k + 1);
      const a = j0 * side + i0;
      const b = j1 * side + i1;
      index.push(a, b, first + k, b, first + k + 1, first + k);
    }
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  // The slopes come from a picture. This is only what three.js asks for where a shadow falls.
  shape.setAttribute('normal', new THREE.Float32BufferAttribute(position.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  shape.setIndex(index);
  return shape;
}

/** The lowest and highest ground in every square of the land, for squares of several sizes. */
function ranges(land: Land): Array<{ columns: number; rows: number; low: Float32Array; high: Float32Array }> {
  const { frame, heights, low: base, step: unit } = land;
  let columns = Math.ceil(frame.width / LEAF);
  let rows = Math.ceil(frame.depth / LEAF);
  let low = new Float32Array(columns * rows).fill(Infinity);
  let high = new Float32Array(columns * rows).fill(-Infinity);
  for (let r = 0; r < land.rows; r += 1) {
    for (let c = 0; c < land.columns; c += 1) {
      const h = base + unit * heights[r * land.columns + c]!;
      // A height on the line between two squares belongs to both.
      for (const cr of r % LEAF === 0 && r > 0 ? [r / LEAF - 1, r / LEAF] : [Math.floor(r / LEAF)]) {
        for (const cc of c % LEAF === 0 && c > 0 ? [c / LEAF - 1, c / LEAF] : [Math.floor(c / LEAF)]) {
          if (cr >= rows || cc >= columns) continue;
          const i = cr * columns + cc;
          if (h < low[i]!) low[i] = h;
          if (h > high[i]!) high[i] = h;
        }
      }
    }
  }
  const all = [{ columns, rows, low, high }];
  for (let level = 1; level <= 4; level += 1) {
    const nextColumns = Math.ceil(columns / 2);
    const nextRows = Math.ceil(rows / 2);
    const nextLow = new Float32Array(nextColumns * nextRows).fill(Infinity);
    const nextHigh = new Float32Array(nextColumns * nextRows).fill(-Infinity);
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < columns; c += 1) {
        const i = (r >> 1) * nextColumns + (c >> 1);
        nextLow[i] = Math.min(nextLow[i]!, low[r * columns + c]!);
        nextHigh[i] = Math.max(nextHigh[i]!, high[r * columns + c]!);
      }
    }
    [columns, rows, low, high] = [nextColumns, nextRows, nextLow, nextHigh];
    all.push({ columns, rows, low, high });
  }
  return all;
}

/** A ring on the ground, a spot, or the squares that show how a green slopes. */
export interface Mark {
  x: number;
  z: number;
  radius: number;
  /** How visible it is, from 0 to 1. */
  show: number;
  /** 0 white, 1 yellow, 2 blue, 3 red. */
  tint: number;
  /** A filled spot instead of a ring. */
  spot: boolean;
}

export interface Ground {
  mesh: THREE.Mesh;
  heights: Heights;
  /** Picks the patches for a camera. `detail` is how far the fine patches reach: 1 is the usual. */
  look(eye: THREE.PerspectiveCamera, detail: number): void;
  /** The hole in the green, or none. */
  cup(x: number, z: number, shown: boolean): void;
  mark(which: number, mark: Mark | null): void;
  /** The squares on a green: around a place, as far as `radius`, as visible as `show`. */
  grid(x: number, z: number, radius: number, show: number): void;
  /** The shadow of the ball: where it falls, how wide and how dark. */
  ballShadow(x: number, z: number, radius: number, strength: number): void;
  /** The shadow of something that stands: from its foot to where the shadow of its top falls. */
  cast(which: number, x0: number, z0: number, x1: number, z1: number, radius: number, strength: number): void;
}

const hex = (color: string): Formula => vec3(...tone(color));

/** The slope to the east and to the south, as the picture of the slopes keeps it: see `slopeTone`. */
export const slopeAt = (relief: Formula): Formula => {
  const kept = relief.rg.mul(255).sub(127.5).div(127.5);
  return kept.mul(kept.abs()).mul(SLOPE_REACH);
};

// The colours of grass look dull here: the sun is strong, and the film curve makes a strong light brighter and yellower.
export const SEMI: Formula = hex('#476337');

/** Grass that nobody mows: the rough, and tall grass with straw-coloured heads over green. `tall` is how much of the second there is. */
export function wildGrass(of: Record<'patchy' | 'clumps' | 'blades' | 'tufts' | 'streaks' | 'relief', Formula>): Record<'rough' | 'straw' | 'tall', Formula> {
  const { patchy, clumps, blades, tufts, streaks, relief } = of;
  return {
    rough: mix(hex('#3a5030'), hex('#485d37'), clamp(patchy.mul(1.3).add(clumps.mul(0.6)).add(0.5), 0, 1)).mul(blades.mul(0.6).add(1)).mul(tufts.mul(0.22).add(1)),
    straw: mix(hex('#5b6342'), hex('#93855e'), clamp(clumps.mul(1.5).add(patchy.mul(1.2)).add(streaks.mul(0.9)).add(0.56), 0, 1)).mul(streaks.mul(0.75).add(1)).mul(blades.mul(0.5).add(1)),
    tall: smoothstep(0.36, 0.64, relief.b.add(clumps.mul(0.16))),
  };
}

/** Hills beyond the course: their height, and how they slope to the east and to the south. */
const hillsAt: Formula = Fn(([x, z, out]: [Formula, Formula, Formula]) => {
  const a = x.mul(0.0041).add(1.3);
  const b = z.mul(0.0033);
  const c = x.mul(0.0097).add(z.mul(0.0071));
  const d = z.mul(0.019).sub(x.mul(0.013));
  const height = sin(a).mul(cos(b)).mul(17).add(sin(c).mul(9)).add(sin(d).mul(3.5)).add(34).add(smoothstep(450, 2600, out).mul(110));
  const east = cos(a).mul(cos(b)).mul(17 * 0.0041).add(cos(c).mul(9 * 0.0097)).sub(cos(d).mul(3.5 * 0.013));
  const south = sin(a).mul(sin(b)).mul(-17 * 0.0033).add(cos(c).mul(9 * 0.0071)).add(cos(d).mul(3.5 * 0.019));
  return vec3(height, east, south);
});

export function createGround(land: Land, tex: Textures): Ground {
  const { frame } = land;
  const heights = createHeights(land);
  const east = frame.x0 + frame.width;

  // ---- The shape: one patch, drawn once for every place it is needed.
  const shape = patchShape();
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = shape.index;
  geometry.setAttribute('position', shape.getAttribute('position'));
  geometry.setAttribute('normal', shape.getAttribute('normal'));
  /** Where a patch begins, how long one of its squares is, and how far its skirt hangs down. */
  const patches = new THREE.InstancedBufferAttribute(new Float32Array(MOST_PATCHES * 4), 4);
  patches.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('tile', patches);
  /** For the west, east, north and south edge of a patch: 1 where a patch twice as large lies beside it. */
  const joins = new THREE.InstancedBufferAttribute(new Float32Array(MOST_PATCHES * 4), 4);
  joins.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('joins', joins);
  geometry.instanceCount = 1;

  const corner: Formula = attribute('position', 'vec3');
  const patch: Formula = attribute('tile', 'vec4');
  const join: Formula = attribute('joins', 'vec4');
  // Beside a larger patch, every other corner of the edge moves onto its neighbour: then both edges are the same line.
  const alongZ = max(step(corner.x, 0.5).mul(join.x), step(SQUARES - 0.5, corner.x).mul(join.y));
  const alongX = max(step(corner.z, 0.5).mul(join.z), step(SQUARES - 0.5, corner.z).mul(join.w));
  const snapped = vec2(corner.x.sub(corner.x.mod(2).mul(alongX)), corner.z.sub(corner.z.mod(2).mul(alongZ)));
  const flat: Formula = patch.xy.add(snapped.mul(patch.z));
  /** How far outside the course a place is, to the north or the east, where the land goes on. */
  const outside = (place: Formula): Formula => length(vec2(max(float(frame.z0).sub(place.y), 0), max(place.x.sub(east), 0)));
  const height: Formula = Fn(() => {
    const own = heights.corner(flat.sub(vec2(frame.x0, frame.z0)));
    const out = outside(flat);
    const hills = hillsAt(flat.x, flat.y, out).x;
    // Where the edge of the course is sea, the sea goes on.
    return mix(own, hills, smoothstep(0, 320, out).mul(smoothstep(-0.5, 3, own)));
  })();
  const high: Formula = varying(height);

  // ---- What the ground looks like at a place.
  const cup = uniform(new THREE.Vector4(0, 0, 0, 0));
  const marks = Array.from({ length: MARKS }, () => new THREE.Vector4());
  const markLooks = Array.from({ length: MARKS }, () => new THREE.Vector4());
  const squares = uniform(new THREE.Vector4(0, 0, 1, 0));
  const ball = uniform(new THREE.Vector4(0, 0, 1, 0));
  const casts = Array.from({ length: CASTS }, () => new THREE.Vector4());
  const castLooks = Array.from({ length: CASTS }, () => new THREE.Vector4(1, 0, 0, 0));
  const markAt: Formula = uniformArray(marks, 'vec4');
  const markLook: Formula = uniformArray(markLooks, 'vec4');
  const castAt: Formula = uniformArray(casts, 'vec4');
  const castLook: Formula = uniformArray(castLooks, 'vec4');

  const light: Formula = Fn(() => {
    const at: Formula = positionWorld.xz;
    const spot = at.sub(vec2(frame.x0, frame.z0)).div(vec2(frame.width, frame.depth));
    const turf: Formula = texture(tex.turf, spot);
    const relief: Formula = texture(tex.relief, spot);
    const shade: Formula = texture(tex.shade, spot);
    const out = outside(at);
    const beyond = smoothstep(0, 60, out);
    /** Metres of ground under one pixel. */
    const grain = length(fwidth(at));
    const soft = grain.mul(0.7).add(0.025);
    /** 1 inside an edge, 0 outside, with the edge as wide as a pixel. */
    const within = (gap: Formula, edge = 0): Formula => float(1).sub(smoothstep(soft.negate(), soft, gap.sub(edge)));
    const fairFar = float(0.5).sub(turf.r).mul(2 * EDGE_REACH);
    const greenFar = float(0.5).sub(turf.g).mul(2 * EDGE_REACH);
    const sandFar = float(0.5).sub(turf.b).mul(2 * EDGE_REACH);
    const onGreen = within(greenFar);
    const onCollar = within(greenFar, FRINGE);
    const onFair = within(fairFar);
    const onSemi = within(fairFar, FIRST_CUT);
    const onSand = within(sandFar).mul(float(1).sub(onGreen));

    const fine: Formula = texture(tex.detail, at.mul(0.47));
    const wide: Formula = texture(tex.detail, at.mul(0.029).add(vec2(0.37, 0.11)));
    const blades = fine.r.sub(0.5);
    // Two sizes of the same picture, one of them turned: then one does not see that it repeats.
    const turned: Formula = texture(tex.detail, vec2(at.x.mul(0.23).add(at.y.mul(0.13)), at.y.mul(0.23).sub(at.x.mul(0.13))));
    const tufts = fine.g.add(turned.g).mul(0.6).sub(0.6);
    /** The grain of short grass. */
    const nap = blades.add(turned.r.sub(0.5)).add(tufts.mul(0.4));
    const clumps = wide.g.sub(0.5);
    const patchy = shade.b.sub(0.5);

    const slope: Formula = slopeAt(relief);
    const hills = hillsAt(at.x, at.y, out);
    const lean: Formula = mix(slope, hills.yz, beyond);
    const steep = length(slope).mul(float(1).sub(beyond));

    // ---- Grass, from the wildest to the finest.
    const streaks: Formula = texture(tex.detail, vec2(at.x.mul(0.9).add(at.y.mul(0.35)), at.y.mul(0.13).sub(at.x.mul(0.05)))).r.sub(0.5);
    const { rough, straw, tall } = wildGrass({ patchy, clumps, blades, tufts, streaks, relief });
    let color: Formula = mix(rough, straw, tall.mul(float(1).sub(beyond)));
    // Beyond the course: heath, and woods in the folds. Their shapes are large and never the same twice,
    // so that no pattern shows on a far hill.
    const country: Formula = texture(tex.noise, at.mul(0.0021).add(vec2(0.31, 0.77))).r;
    const woods = smoothstep(-0.03, 0.09, country.sub(0.5).add(clumps.mul(0.1)));
    color = mix(color, mix(hex('#5b6647'), hex('#304430'), woods), beyond);
    const semi = SEMI.mul(nap.mul(0.5).add(1)).mul(patchy.mul(0.24).add(1));
    color = mix(color, semi, onSemi);
    // The fairway is mown in two directions: lighter and darker diamonds.
    const sharp = float(1).div(grain.mul(0.6).add(0.12));
    const mown = clamp(sin(at.x.add(at.y).mul(Math.PI / 9.4)).mul(sin(at.x.sub(at.y).mul(Math.PI / 9.4))).mul(sharp), -1, 1);
    const fairway = hex('#53753f').mul(mown.mul(0.085).add(1)).mul(nap.mul(0.58).add(1)).mul(patchy.mul(0.16).add(1));
    color = mix(color, fairway, onFair);
    const collar = hex('#577b43').mul(nap.mul(0.34).add(1));
    color = mix(color, collar, onCollar);
    const stripes = clamp(sin(at.x.mul(0.8).add(at.y.mul(0.6)).mul(Math.PI / 2.7)).mul(sharp), -1, 1);
    const green = hex('#638b4e').mul(stripes.mul(0.045).add(1)).mul(nap.mul(0.2).add(1)).mul(patchy.mul(0.07).add(1));
    color = mix(color, green, onGreen);

    // ---- Sand: bunkers, with a darker edge under the lip, and the beach, wet near the water.
    const grit = fine.b.sub(0.5);
    const lip = smoothstep(-0.9, 0, sandFar);
    const bunker = hex('#e6d6aa').mul(grit.mul(0.2).add(1)).mul(float(1).sub(lip.mul(0.2)));
    color = mix(color, bunker, onSand);
    const shore = float(1).sub(smoothstep(BEACH_TOP - 0.12, BEACH_TOP + 0.14, high.add(clumps.mul(0.25)))).mul(float(1).sub(onFair)).mul(float(1).sub(onCollar));
    const beach = mix(hex('#d9c697'), hex('#9c8a63'), float(1).sub(smoothstep(0.05, 0.55, high))).mul(grit.mul(0.16).add(1));
    color = mix(color, beach, shore);

    // ---- Rock where it is too steep for anything to grow.
    const bare = smoothstep(0.6, 0.95, steep.add(clumps.mul(0.3))).mul(float(1).sub(onSand)).mul(float(1).sub(onGreen));
    // Layers of stone, lighter and darker and nearly level.
    const turns = high.mul(1.9).add(wide.r.mul(2.6));
    // Far away the layers are thinner than a pixel: there the rock is one even colour.
    const layered = float(1).sub(smoothstep(1.2, 2.6, fwidth(turns)));
    const layers = sin(turns).mul(0.3).add(sin(turns.mul(2.7).add(1.3)).mul(0.14)).mul(layered).add(0.5);
    const rock = mix(hex('#6b6258'), hex('#a39581'), layers).mul(patchy.mul(0.3).add(1)).mul(blades.mul(0.18).add(1));
    color = mix(color, rock, bare);
    // Rain makes everything darker.
    color = color.mul(float(1).sub(air.state.y.mul(0.22)));

    // ---- Light. Rough grass is bumpy, a green is smooth.
    const bumpy = mix(float(0.3), float(0.08), max(onFair, onCollar)).mul(float(1).sub(onSand.mul(0.6)));
    const bump = vec2(blades, tufts).mul(bumpy).add(vec2(clumps, wide.r.sub(0.5)).mul(0.06));
    const normal = normalize(vec3(lean.x.negate().add(bump.x), 1, lean.y.negate().add(bump.y)));
    let sunny: Formula = mix(float(1), shade.r, air.state.x.mul(float(1).sub(beyond)));
    const open = mix(shade.g, float(1), beyond);

    // The shadow of the ball, and of the things that stand on the ground.
    const ballFar = length(at.sub(ball.xy));
    let shadow: Formula = float(1).sub(float(1).sub(smoothstep(ball.z.mul(0.35), ball.z, ballFar)).mul(ball.w));
    for (let i = 0; i < CASTS; i += 1) {
      const line: Formula = castAt.element(i);
      const how: Formula = castLook.element(i);
      const along = line.zw.sub(line.xy);
      const share = clamp(dot(at.sub(line.xy), along).div(max(dot(along, along), 0.0001)), 0, 1);
      const gap = length(at.sub(line.xy).sub(along.mul(share)));
      shadow = shadow.mul(float(1).sub(float(1).sub(smoothstep(how.x.mul(0.4), how.x, gap)).mul(how.y)));
    }
    const golfer = golferShade();
    sunny = sunny.mul(mix(float(1), shadow, air.state.x)).mul(golfer);

    let lightOut: Formula = lit({ color, normal, sun: sunny, sky: open.mul(shadow.mul(golfer).mul(0.25).add(0.75)), gloss: air.state.y.mul(0.22).mul(float(1).sub(onSand)), polish: float(40) });
    // Grass shines a little when the eye looks low across it toward the sun.
    const eye = normalize(cameraPosition.sub(positionWorld));
    const sheen = float(1).sub(max(dot(normal, eye), 0)).pow(4);
    lightOut = lightOut.add(air.sun.mul(color).mul(sheen).mul(sunny).mul(0.5).mul(float(1).sub(onSand)));

    // ---- The hole.
    const cupFar = length(at.sub(cup.xy));
    const hole = float(1).sub(smoothstep(CUP_RADIUS - 0.004, float(CUP_RADIUS).add(soft), cupFar)).mul(cup.z);
    const rim = float(1).sub(smoothstep(0.005, float(0.012).add(soft), cupFar.sub(CUP_RADIUS).abs())).mul(cup.z).mul(0.4);
    lightOut = mix(lightOut, vec3(0.9), rim);
    lightOut = mix(lightOut, vec3(0.012, 0.014, 0.01), hole);
    lightOut = inAir(lightOut, positionWorld);

    // ---- The squares that show how a green slopes: lines a metre apart, and beads that run downhill along them.
    const lineWide = soft.mul(0.9).add(0.012);
    const lines: Formula = float(1).sub(smoothstep(lineWide.mul(0.5), lineWide, fract(at.add(0.5)).sub(0.5).abs()));
    const beat = fract(clock.mul(0.42));
    const run = slope.mul(-26).mul(beat);
    const bead: Formula = float(1).sub(smoothstep(0.05, 0.11, fract(at.sub(run).add(0.5)).sub(0.5).abs()));
    const beadOn = max(lines.y.mul(bead.x), lines.x.mul(bead.y)).mul(sin(beat.mul(Math.PI)));
    const inReach = float(1).sub(smoothstep(squares.z.mul(0.75), squares.z, length(at.sub(squares.xy)))).mul(max(onGreen, onCollar.mul(0.6))).mul(squares.w);
    const tilt = length(slope);
    const warm = mix(mix(vec3(0.5, 0.9, 1.6), vec3(1.6, 1.5, 0.5), smoothstep(0.008, 0.028, tilt)), vec3(1.9, 0.55, 0.3), smoothstep(0.03, 0.06, tilt));
    lightOut = mix(lightOut, vec3(1.25), max(lines.x, lines.y).mul(inReach).mul(0.2));
    lightOut = mix(lightOut, warm.mul(1.6), beadOn.mul(inReach).mul(0.95));

    // ---- Rings and spots for aiming.
    for (let i = 0; i < MARKS; i += 1) {
      const mark: Formula = markAt.element(i);
      const how: Formula = markLook.element(i);
      const gap = length(at.sub(mark.xy));
      const band = mark.z.mul(0.11).add(soft);
      const ring = float(1).sub(smoothstep(band.mul(0.5), band, gap.sub(mark.z.sub(band)).abs()));
      const middle = float(1).sub(smoothstep(mark.z.mul(0.1), mark.z.mul(0.1).add(soft.mul(2)), gap));
      const disc = float(1).sub(smoothstep(mark.z.sub(soft.mul(2)), mark.z, gap));
      const shown = mix(max(ring, middle), disc, how.y).mul(mark.w);
      // White, gold, blue, and the red of the flag.
      const cool = mix(mix(vec3(2.6), vec3(2.8, 2.1, 0.5), clamp(how.x, 0, 1)), vec3(0.6, 1.6, 2.9), clamp(how.x.sub(1), 0, 1));
      const tint = mix(cool, vec3(3.0, 0.42, 0.3), clamp(how.x.sub(2), 0, 1));
      lightOut = mix(lightOut, tint, shown.mul(0.86));
    }
    return lightOut;
  })();

  const material = new THREE.MeshBasicNodeMaterial();
  material.positionNode = vec3(flat.x, height.sub(corner.y.mul(patch.w)), flat.y);
  material.fragmentNode = vec4(develop(light), 1);
  material.side = THREE.DoubleSide;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;

  // ---- Which patches: large ones far away, small ones near the camera.
  const origin = { x: frame.x0 - 512, z: frame.z0 - 2560 };
  const range = ranges(land);
  // The land's west and south edges go on as they are, out to sea.
  let seaHigh = 1;
  for (let c = 0; c < land.columns; c += 1) seaHigh = Math.max(seaHigh, land.low + land.step * land.heights[(land.rows - 1) * land.columns + c]! + 1);
  for (let r = 0; r < land.rows; r += 1) seaHigh = Math.max(seaHigh, land.low + land.step * land.heights[r * land.columns]! + 1);
  const frustum = new THREE.Frustum();
  const matrix = new THREE.Matrix4();
  const box = new THREE.Box3();
  let count = 0;
  let reach = 2.4;
  /** Puts the box around a square of the land into `box`. */
  const bound = (x: number, z: number, level: number): void => {
    const size = LEAF << level;
    // Beyond the course to the north and the east there are hills, as high as this.
    let low = -12;
    let high = 190;
    if (x + size <= frame.x0 || z >= frame.z0 + frame.depth) {
      // The sea to the west and the south.
      high = seaHigh;
    } else if (level <= 4) {
      const { columns, rows, low: lows, high: highs } = range[level]!;
      const c = Math.round((x - frame.x0) / size);
      const r = Math.round((z - frame.z0) / size);
      if (c >= 0 && r >= 0 && c < columns && r < rows) {
        low = lows[r * columns + c]!;
        // A square on the east edge has the first of the hills in it.
        high = highs[r * columns + c]! + (x + size > east ? 9 : 0);
      }
    }
    box.min.set(x, low - 1.5, z);
    box.max.set(x + size, high + 1, z + size);
  };
  /** Whether a square is near enough to be drawn as four smaller ones. */
  const splits = (x: number, z: number, level: number, eye: THREE.Vector3): boolean => {
    if (level >= LEVELS) return true;
    bound(x, z, level);
    return level > 0 && box.distanceToPoint(eye) < (LEAF << level) * reach;
  };
  const visit = (x: number, z: number, level: number, eye: THREE.Vector3): void => {
    const size = LEAF << level;
    bound(x, z, level);
    if (!frustum.intersectsBox(box)) return;
    if (level > 0 && box.distanceToPoint(eye) < size * reach) {
      const half = size / 2;
      visit(x, z, level - 1, eye);
      visit(x + half, z, level - 1, eye);
      visit(x, z + half, level - 1, eye);
      visit(x + half, z + half, level - 1, eye);
      return;
    }
    if (count >= MOST_PATCHES) return;
    patches.setXYZW(count, x, z, size / SQUARES, (size / SQUARES) * 0.25 + 0.08);
    // The square this one is a quarter of, and its neighbours: are they drawn whole?
    const twice = size * 2;
    const px = origin.x + Math.floor((x - origin.x) / twice) * twice;
    const pz = origin.z + Math.floor((z - origin.z) / twice) * twice;
    const top = level + 1 >= LEVELS;
    joins.setXYZW(
      count,
      !top && x === px && !splits(px - twice, pz, level + 1, eye) ? 1 : 0,
      !top && x !== px && !splits(px + twice, pz, level + 1, eye) ? 1 : 0,
      !top && z === pz && !splits(px, pz - twice, level + 1, eye) ? 1 : 0,
      !top && z !== pz && !splits(px, pz + twice, level + 1, eye) ? 1 : 0,
    );
    count += 1;
  };

  const setMark = (which: number, mark: Mark | null): void => {
    marks[which]!.set(mark?.x ?? 0, mark?.z ?? 0, mark?.radius ?? 1, mark?.show ?? 0);
    markLooks[which]!.set(mark?.tint ?? 0, mark?.spot ? 1 : 0, 0, 0);
  };

  return {
    mesh,
    heights,
    look(eye, detail) {
      reach = 2.4 * detail;
      matrix.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse);
      frustum.setFromProjectionMatrix(matrix, eye.coordinateSystem);
      count = 0;
      visit(origin.x, origin.z, LEVELS - 1, eye.position);
      geometry.instanceCount = Math.max(1, count);
      patches.needsUpdate = true;
      joins.needsUpdate = true;
    },
    cup(x, z, shown) {
      cup.value.set(x, z, shown ? 1 : 0, 0);
    },
    mark: setMark,
    grid(x, z, radius, show) {
      squares.value.set(x, z, radius, show);
    },
    ballShadow(x, z, radius, strength) {
      ball.value.set(x, z, radius, strength);
    },
    cast(which, x0, z0, x1, z1, radius, strength) {
      casts[which]!.set(x0, z0, x1, z1);
      castLooks[which]!.set(radius, strength, 0, 0);
    },
  };
}
