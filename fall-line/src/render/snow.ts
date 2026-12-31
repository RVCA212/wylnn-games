/** The snow of a slope: one sheet that follows the piste, in lengths that are drawn coarser the farther away they are. */
import * as THREE from 'three/webgpu';
import { abs, attribute, cameraPosition, clamp, dot, float, floor, fract, fwidth, max, mix, normalize, positionWorld, pow, sin, smoothstep, step, texture, uniform, vec2, vec3 } from 'three/tsl';
import { groundAt, kickerAt, lineAt, type Ground, type PlacedKicker, type Spot } from '../world/ground';
import { step as stepped } from '../math/numbers';
import { through } from '../world/curve';
import { AFTER, BEFORE, HALF, KICKERS } from '../world/runs';
import { SNOW, bounce, chance, lightAt, ownShadow, paint, skylight, sunWay, sunlight, type Formula } from './look';
import type { Rest } from './rest';

/** Metres down the valley that one length covers. */
const LENGTH = 64;
/** Places to the side of the middle of the piste, in metres: close together on it, wider apart where the other ways are. */
const FINE = 24;
const OTHERS = 80;
const across: number[] = [];
for (let side = 0; side <= FINE; side += 1) across.push(side);
for (let side = FINE + 2; side <= OTHERS; side += 2) across.push(side);
/** After the last of these, the rest up to the edge of the world is shared evenly. */
const REST = 3;
const SIDES = across.length + REST - 1;
const COLS = SIDES * 2 + 1;
/** The steps in which a length can be drawn. */
const STEPS = [1, 2, 4, 8] as const;
/** From this many metres on, the next step is good enough. */
const COARSER = [70, 170, 380];

function sideAt(column: number, way: number): number {
  const k = column - SIDES;
  const n = Math.abs(k);
  if (n < across.length) return k < 0 ? -across[n]! : across[n]!;
  const last = across[across.length - 1]!;
  const edge = HALF - 1 - (k < 0 ? -way : way);
  return (k < 0 ? -1 : 1) * (last + ((edge - last) * (n - across.length + 1)) / REST);
}

/** The corners of the triangles of a sheet, for each step. After its rows come two that hang down below the snow, see `hem`. */
function meshIndex(rows: number, wide: number, step: number): Uint16Array {
  const list: number[] = [];
  const columns: number[] = [];
  for (let i = 0; i < wide; i += step) columns.push(i);
  if (columns[columns.length - 1] !== wide - 1) columns.push(wide - 1);
  const lines: number[] = [];
  for (let j = 0; j < rows; j += step) lines.push(j);
  if (lines[lines.length - 1] !== rows - 1) lines.push(rows - 1);
  const quad = (a: number, b: number, c: number, d: number): void => {
    list.push(a, b, c, b, d, c);
  };
  for (let j = 0; j + 1 < lines.length; j += 1) {
    for (let i = 0; i + 1 < columns.length; i += 1) {
      const [p, q] = [lines[j]! * wide, lines[j + 1]! * wide];
      quad(p + columns[i]!, p + columns[i + 1]!, q + columns[i]!, q + columns[i + 1]!);
    }
  }
  const [top, end] = [rows * wide, (rows + 1) * wide];
  for (let i = 0; i + 1 < columns.length; i += 1) {
    const [a, b] = [columns[i]!, columns[i + 1]!];
    quad(top + a, top + b, a, b);
    quad((rows - 1) * wide + a, (rows - 1) * wide + b, end + a, end + b);
  }
  return Uint16Array.from(list);
}

export interface Snow {
  object: THREE.Group;
  /** Chooses how fine each length has to be, seen from here. */
  look(y: number): void;
  dispose(): void;
}

export interface SnowLook {
  material: THREE.Material;
  /** Where the finish line is, in metres down the valley. */
  finish: { value: number };
}

/** The picture with the tracks covers this many metres across the piste and down. */
const TRACKS_WIDE = 24;
const TRACKS_LONG = 64;

export function createSnowLook(tex: { snow: THREE.Texture; tracks: THREE.Texture }): SnowLook {
  const finish = uniform(1000);
  const at: Formula = positionWorld;
  // How the snow leans, how much of it is rock, and the metres up to the lip of a ramp: on the wall under the lip they are less than nothing.
  const lay: Formula = attribute('lay', 'vec4');
  const course: Formula = attribute('course', 'vec4');
  // How far to the side of the middle of the nearest way, how far inside of its edge, how far to a line across it, and how well the machines have groomed it.
  const groomed: Formula = course.w;
  const side = course.x;
  const inside = course.y;
  const far = at.sub(cameraPosition).length();
  const baked = lightAt(at);

  // ---- Its shape: swells and lumps in the wild snow, fine ribs where the machines have been.
  const beside = smoothstep(-1.2, 1.6, inside.negate());
  // Where no machine goes, the wind has drawn long, low waves down the slope.
  const wild = max(beside, float(1).sub(groomed).mul(0.62));
  // On a wall, of rock or under the lip of a jump, one goes on with the height, not with the way down the valley.
  const wall = step(0.6, max(lay.z, abs(lay.y).mul(0.2)));
  const combed = groomed.mul(float(1).sub(beside)).mul(wall.oneMinus());
  const swell = texture(tex.snow, at.yx.div(74));
  const on = mix(at.y, at.z.mul(-0.8), wall);
  const large = texture(tex.snow, vec2(at.x, on).div(9.5));
  const small = texture(tex.snow, vec2(on, at.x.negate()).div(2.3));
  const lumps: Formula = large.rg.sub(0.5).mul(mix(float(0.2), float(0.66), wild)).add(small.rg.sub(0.5).mul(mix(float(0.2), float(0.36), wild)).mul(smoothstep(60, 12, far))).add(swell.gr.sub(0.5).mul(mix(float(0.34), float(0.5), wild))).add((texture(tex.snow, vec2(at.x.div(5.2), at.y.div(31))) as Formula).rg.sub(0.5).mul(vec2(0.5, 0.16)).mul(float(1).sub(combed)).mul(smoothstep(150, 30, far)));
  // The lines of those who were here before.
  const line = texture(tex.tracks, vec2(side.div(TRACKS_WIDE), at.y.div(TRACKS_LONG))).sub(0.5).mul(float(1).sub(beside)).mul(mix(float(1.5), float(1), groomed));
  const ribs = side.div(0.1);
  // Where a rib is thinner than two pixels, it melts into the rest.
  const clear: Formula = smoothstep(0.55, 0.16, fwidth(ribs)).mul(combed);
  // Low light makes the smallest thing stand out. Half of that is enough.
  const low = clamp(sunWay.z.mul(1.75).add(0.16), 0, 1);
  const rib: Formula = sin(ribs.mul(Math.PI * 2)).mul(clear).mul(mix(0.08, 0.17, small.b)).mul(smoothstep(0.24, 0.05, abs(line.b))).mul(low);
  // The machines go up and down beside each other: every 4.6 metres there is a small edge.
  const lane = side.div(4.6).add(0.5);
  const seam = fract(lane).sub(0.5);
  const seamWide = max(fwidth(lane), 0.018);
  const edge = smoothstep(seamWide.mul(1.6), 0, abs(abs(seam).sub(0.5))).mul(combed);
  const slope = lay.xy.add(lumps.mul(low.mul(0.6).add(0.4))).add(vec2(rib.add(edge.mul(0.12)), 0)).add(line.rg.mul(low.mul(1.1)));
  const normal = normalize(vec3(slope.x.negate(), slope.y.negate(), 1));

  // ---- Its color. The two lines across, at the start and at the finish, are sprayed on, and frayed at the edges.
  const cloud = large.b.mul(0.35).add(small.b.mul(0.25)).add(swell.b.mul(0.4)).sub(0.5);
  const tone = mix(chance(vec2(floor(lane), 3.7)).mul(0.035).add(0.975), float(1), float(1).sub(combed)).add(line.b.mul(0.36)).add(cloud.mul(0.2));
  const fray = small.b.sub(0.5).mul(0.2);
  const dye = smoothstep(max(fwidth(course.z), 0.012).add(0.06), 0, abs(course.z).sub(0.2).add(fray)).mul(smoothstep(0.7, 1.1, inside)).mul(0.93);
  const old = baked.b.mul(smoothstep(0.1, 0.45, baked.b));
  // A ramp has blue lines along its sides and on its lip. They begin on the snow before it, so one sees from far away where it goes up.
  const thin = max(fwidth(inside), 0.012).add(0.05);
  const rail = smoothstep(thin, 0, abs(abs(side).sub(RAIL)).sub(0.13).add(fray.mul(0.5))).mul(step(0, lay.w));
  const lip = smoothstep(max(fwidth(lay.w), 0.012).add(0.05), 0, abs(lay.w.sub(0.2)).sub(0.5).add(fray.mul(0.5))).mul(step(abs(side), RAIL + 0.13));
  const blue = max(rail, lip).mul(step(lay.w, RUN_UP)).mul(0.9);
  // Rock looks out where it is too steep for snow, and in spots on the edge above.
  const rocky = smoothstep(0.5, 0.6, lay.z.add(large.b.sub(0.5).mul(0.8)).add(small.b.sub(0.5).mul(0.45)));
  const cracks = smoothstep(0, 0.09, abs(small.r.sub(0.5))).mul(0.45).add(0.55).mul(smoothstep(0, 0.06, abs(large.g.sub(0.5))).mul(0.5).add(0.5));
  const stone = mix(vec3(0.075, 0.08, 0.105), vec3(0.235, 0.235, 0.275), large.b.mul(0.7).add(small.b.mul(0.6)).sub(0.15).clamp(0, 1)).mul(cracks);
  const own = mix(mix(mix(SNOW.mul(tone).mul(float(1).sub(old.mul(0.13))), vec3(0.86, 0.09, 0.03), dye), vec3(0.03, 0.13, 0.62), blue), stone, rocky);

  // ---- Its light. Snow is a little clear: the light goes round small bumps, and the shade is blue.
  const sunny = baked.r.mul(ownShadow());
  const facing = dot(normal, sunWay);
  const soft = max(facing, 0).mul(0.82).add(clamp(facing.mul(0.5).add(0.25), 0, 1).mul(0.18));
  const shade = float(1).sub(old.mul(0.35));
  // A wall, of rock or under the lip of a jump, looks at half of the sky, and at the snow before it.
  const steep = smoothstep(0.75, 0.5, normal.z);
  let light: Formula = own.mul(sunlight.mul(soft).mul(sunny).mul(shade).add(skylight.mul(baked.g).mul(mix(normal.z, normal.z.mul(0.5).add(0.5), steep))).add(bounce.mul(steep.mul(0.5))));

  // ---- Its glitter: single grains that throw the sun into the eye, one here, one there, as the eye moves.
  const eye = normalize(cameraPosition.sub(at));
  const grain = at.xy.mul(52);
  const cell = floor(grain);
  const luck = chance(cell);
  const turn = fract(luck.mul(17.3).add(dot(eye, vec3(7.1, 5.3, 9.7)).mul(1.4)));
  const spark = smoothstep(0.985, 1, turn).mul(smoothstep(0.42, 0.1, fract(grain).sub(0.5).length())).mul(smoothstep(11, 2.5, far));
  const veil = pow(max(dot(eye.negate().reflect(normal), sunWay), 0), 14).mul(0.16);
  light = light.add(sunlight.mul(spark.mul(2.6).add(veil)).mul(sunny).mul(float(1).sub(max(dye, rocky))));
  return { material: paint(light), finish: finish as unknown as { value: number } };
}

/** The blue lines run so many metres beside the middle of a ramp, and begin so many metres before its lip. */
const RAIL = KICKERS.L.half - 0.5;
const RUN_UP = 60;
/** Where there is no ramp. */
const NO_RAMP = 99;

/** The soft shoulders of a jump: how far out on them, from its level part to where they end. */
const SHOULDER = [0, 0.22, 0.44, 0.67, 0.89, 1.04];

/** The jumps of a slope, built of the same snow. The lines on them are part of the snow's look: a ramp has them at its sides and on its lip, a kicker in the wood only on its lip. */
function kickerShape(ground: Ground): THREE.BufferGeometry {
  const position: number[] = [];
  const lay: number[] = [];
  const course: number[] = [];
  const index: number[] = [];
  const spot: Spot = { z: 0, gx: 0, gy: 0 };
  const add = (kicker: PlacedKicker, along: number, across: number, lower: number, wall: number): void => {
    const x = kicker.x + kicker.dx * (along - kicker.long) + kicker.dy * across;
    const y = kicker.y + kicker.dy * (along - kicker.long) - kicker.dx * across;
    groundAt(ground, x, y, spot, false);
    const high = kickerAt(kicker, x, y, spot, true);
    position.push(x, y, spot.z + high * (1 - lower) - lower * 0.4 - (high < 0.01 ? 0.03 : 0));
    // The wall under the lip looks down the valley.
    lay.push(wall ? -kicker.dx * 7 : spot.gx, wall ? -kicker.dy * 7 : spot.gy, 0, wall ? -lower * (high + 0.4) : kicker.long - along);
    // The machines have made the ramps, and shovels the kickers. Nothing else is drawn on it.
    course.push(across, kicker.half + kicker.soft - 0.28 - Math.abs(across), 9, kicker.half === KICKERS.L.half ? 1 : 0);
  };
  for (const kicker of ground.kickers) {
    // The edge of a cliff is as good as level with the snow.
    if (!kicker.gap) continue;
    const sides = [...SHOULDER.map((out) => kicker.half + out * kicker.soft).reverse(), ...Array.from({ length: 5 }, (_, i) => (kicker.half * (4 - i)) / 5)];
    const across = [...sides.map((side) => -side), ...sides.slice(0, -1).reverse()];
    const steps = Math.ceil(kicker.long / 0.55);
    const from = position.length / 3;
    const wide = across.length;
    // The arc ends exactly on the lip: a hair farther there is no jump any more.
    for (let j = 0; j <= steps; j += 1) for (const side of across) add(kicker, Math.min(kicker.long - 1e-4, (kicker.long * j) / steps), side, 0, 0);
    for (let j = 0; j < steps; j += 1) {
      for (let i = 0; i + 1 < wide; i += 1) {
        const a = from + j * wide + i;
        index.push(a, a + 1, a + wide, a + 1, a + wide + 1, a + wide);
      }
    }
    const lip = position.length / 3;
    for (const lower of [0, 1]) for (const side of across) add(kicker, kicker.long - 1e-4, side, lower, 1);
    for (let i = 0; i + 1 < wide; i += 1) index.push(lip + i, lip + i + 1, lip + wide + i, lip + i + 1, lip + wide + i + 1, lip + wide + i);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('lay', new THREE.Float32BufferAttribute(lay, 4));
  geometry.setAttribute('course', new THREE.Float32BufferAttribute(course, 4));
  geometry.setIndex(index);
  return geometry;
}

/** So many lengths make a large one, which has corners only every four metres. It stands for them where the snow is far away. */
const LARGE = 4;
const ROWS = LENGTH + 1;
/** Which corners of a length a large one takes over, across the piste. */
const COARSE = Array.from({ length: Math.ceil(COLS / STEPS[2]) + 1 }, (_, i) => Math.min(COLS - 1, i * STEPS[2]));

/** The numbers of the corners of a length. */
interface Corners {
  position: Float32Array;
  lay: Float32Array;
  course: Float32Array;
}

const cornersFor = (count: number): Corners => ({ position: new Float32Array(count * 3), lay: new Float32Array(count * 4), course: new Float32Array(count * 4) });

function copyCorner(from: Corners, a: number, to: Corners, b: number, lower = 0): void {
  for (let c = 0; c < 3; c += 1) to.position[b * 3 + c] = from.position[a * 3 + c]!;
  for (let c = 0; c < 4; c += 1) [to.lay[b * 4 + c], to.course[b * 4 + c]] = [from.lay[a * 4 + c]!, from.course[a * 4 + c]!];
  to.position[b * 3 + 2] = to.position[b * 3 + 2]! - lower;
}

/** The first and the last row once more, a little lower: they close the gap to a neighbour that is drawn in other steps. */
function hem(corners: Corners, rows: number, wide: number): void {
  for (const [row, copy] of [[0, rows], [rows - 1, rows + 1]] as const) for (let i = 0; i < wide; i += 1) copyCorner(corners, row * wide + i, corners, copy * wide + i, 1.2);
}

function meshOf({ position, lay, course }: Corners, look: THREE.Material): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('lay', new THREE.BufferAttribute(lay, 4));
  geometry.setAttribute('course', new THREE.BufferAttribute(course, 4));
  geometry.computeBoundingSphere();
  const mesh = new THREE.Mesh(geometry, look);
  mesh.matrixAutoUpdate = false;
  return mesh;
}

/** Builds the snow of a slope. It takes a while, see `Rest`. */
export async function createSnow(ground: Ground, { material, finish }: SnowLook, rest: Rest = () => {}): Promise<Snow> {
  const { course } = ground;
  finish.value = course.plan.long;
  const from = -BEFORE + 1;
  const to = course.plan.long + AFTER - 2;
  const object = new THREE.Group();
  const spot: Spot = { z: 0, gx: 0, gy: 0 };
  // The middle run first, then the others.
  const ways = [
    { from: from, to: to, way: course.way, wide: course.wide, marks: [course.plan.long], groomed: through(course.plan.groomed), lips: [] as number[], edges: [] as number[] },
    ...course.lanes.map((lane, i) => ({
      ...lane, marks: [] as number[], groomed: () => Number(lane.cut.groomed),
      lips: course.plan.jumps.filter(({ cut, size }) => cut === i && size === 'L').map(({ at }) => at),
      edges: course.plan.cliffs.filter(({ cut }) => cut === i).map(({ at }) => at),
    })),
  ];

  const index = STEPS.map((step) => new THREE.BufferAttribute(meshIndex(ROWS, COLS, step), 1));
  const wide = COARSE.length;
  const largeRows = (LARGE * LENGTH) / STEPS[2] + 1;
  const largeIndex = [1, 2].map((step) => new THREE.BufferAttribute(meshIndex(largeRows, wide, step), 1));

  interface Part {
    mesh: THREE.Mesh;
    middle: number;
  }
  const larges: { large: Part; small: Part[] }[] = [];
  const count = Math.ceil((to - from) / LENGTH);
  for (let first = 0; first < count; first += LARGE) {
    const coarse = cornersFor(wide * (largeRows + 2));
    const small: Part[] = [];
    const y0 = from + first * LENGTH;
    for (let part = 0; part < LARGE; part += 1) {
      const y1 = y0 + part * LENGTH;
      // A large length can reach beyond the end of the world: there its rows lie on each other.
      const corners = cornersFor(COLS * (ROWS + 2));
      for (let j = 0; j < ROWS; j += 1) {
        const y = Math.min(to, y1 + j);
        const way = course.way(y);
        const here = ways.filter((one) => y >= one.from && y <= one.to).map((one) => ({ way: one.way(y), wide: one.wide(y), mark: one.marks.reduce((near, at) => (Math.abs(y - at) < Math.abs(near) ? y - at : near), 9), groomed: one.groomed(y),
          // Under the ramp itself the snow has no lines.
          lip: one.lips.map((at) => at - y).find((left) => left > KICKERS.L.long - 8 && left < RUN_UP + 8) ?? NO_RAMP,
          edge: one.edges.reduce((most, at) => Math.max(most, y > at + 1 ? 0 : stepped(at - 7, at - 1, y)), 0),
        }));
        const line = lineAt(ground, y);
        for (let i = 0; i < COLS; i += 1) {
          const side = sideAt(i, way);
          const k = j * COLS + i;
          line(way + side, spot);
          corners.position[k * 3] = way + side;
          corners.position[k * 3 + 1] = y;
          corners.position[k * 3 + 2] = spot.z;
          // It belongs to the way that it is deepest in.
          let [best, inside] = [here[0]!, -Infinity];
          for (const one of here) {
            const deep = one.wide - Math.abs(way + side - one.way);
            if (deep > inside) [best, inside] = [one, deep];
          }
          const rock = Math.max(stepped(0.85, 1.5, Math.hypot(spot.gx, spot.gy)), best.edge * (0.36 + 0.3 * stepped(6, 0, inside)));
          corners.lay.set([spot.gx, spot.gy, rock, best.lip], k * 4);
          corners.course[k * 4] = way + side - best.way;
          corners.course[k * 4 + 1] = inside;
          corners.course[k * 4 + 2] = best.mark;
          corners.course[k * 4 + 3] = best.groomed;
        }
        if (j % STEPS[2] === 0) {
          const row = (part * LENGTH + j) / STEPS[2];
          for (let i = 0; i < wide; i += 1) copyCorner(corners, j * COLS + COARSE[i]!, coarse, row * wide + i);
        }
        if (j % 8 === 7) await rest();
      }
      if (y1 >= to) continue;
      hem(corners, ROWS, COLS);
      const mesh = meshOf(corners, material);
      mesh.geometry.setIndex(index[0]!);
      object.add(mesh);
      small.push({ mesh, middle: y1 + LENGTH / 2 });
    }
    hem(coarse, largeRows, wide);
    const mesh = meshOf(coarse, material);
    mesh.geometry.setIndex(largeIndex[0]!);
    object.add(mesh);
    larges.push({ large: { mesh, middle: y0 + (LARGE * LENGTH) / 2 }, small });
  }
  const built = new THREE.Mesh(kickerShape(ground), material);
  built.matrixAutoUpdate = false;
  built.frustumCulled = false;
  object.add(built);

  /** Draws a part in these steps, or not at all. */
  const draw = ({ mesh }: Part, steps: THREE.BufferAttribute | null): void => {
    mesh.visible = steps !== null;
    if (steps && mesh.geometry.index !== steps) mesh.geometry.setIndex(steps);
  };
  const snow: Snow = {
    object,
    look(y) {
      for (const { large, small } of larges) {
        const far = Math.abs(large.middle - y) - (LARGE * LENGTH) / 2;
        const asOne = far > COARSER[1]!;
        draw(large, asOne ? largeIndex[far > COARSER[2]! ? 1 : 0]! : null);
        for (const part of small) {
          const near = Math.abs(part.middle - y) - LENGTH / 2;
          draw(part, asOne ? null : index[near < COARSER[0]! ? 0 : near < COARSER[1]! ? 1 : near < COARSER[2]! ? 2 : 3]!);
        }
      }
    },
    dispose() {
      object.traverse((part) => {
        if (part instanceof THREE.Mesh) (part.geometry as THREE.BufferGeometry).dispose();
      });
    },
  };
  snow.look(0);
  return snow;
}
