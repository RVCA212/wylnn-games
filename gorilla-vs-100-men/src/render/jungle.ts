/**
 * The jungle around the clearing. It is made of flat pictures of plants that look to the middle, in rows one behind the other:
 * low plants in front, then bananas and palms, then trees, and a blurred picture of more trees behind everything.
 */
import * as THREE from 'three/webgpu';
import { abs, attribute, clamp, dot, float, length, max, min, mix, mod, normalize, positionWorld, pow, sin, smoothstep, texture, uv, varying, vec2, vec3 } from 'three/tsl';
import { createRoll } from '../math/numbers';
import { CANOPY, around, canopy, clock, hazeAt, paint, sunWay, sunlight, type Formula } from './look';

/** Where each picture is in the large one (4096 by 2048 pixels), and how many metres it shows. See tools/art/jungle.py. */
const CARDS = {
  bananas: { at: [0, 0, 1024, 1024], wide: 8, high: 8 },
  leaves: { at: [1024, 0, 1024, 1024], wide: 8, high: 8 },
  palms: { at: [2048, 0, 1024, 1024], wide: 8, high: 8 },
  dark: { at: [3072, 0, 1024, 1024], wide: 8, high: 8 },
  ears: { at: [0, 1024, 1024, 512], wide: 8, high: 4 },
  ferns: { at: [1024, 1024, 1024, 512], wide: 8, high: 4 },
  shrubs: { at: [2048, 1024, 1024, 512], wide: 8, high: 4 },
  mixed: { at: [3072, 1024, 1024, 512], wide: 8, high: 4 },
  branches: { at: [0, 1536, 1024, 512], wide: 16, high: 8 },
  branches2: { at: [1024, 1536, 1024, 512], wide: 16, high: 8 },
  trunk1: { at: [2048, 1536, 128, 512], wide: 4, high: 16 },
  trunk2: { at: [2176, 1536, 128, 512], wide: 4, high: 16 },
  trunk3: { at: [2304, 1536, 128, 512], wide: 4, high: 16 },
  trunk4: { at: [2432, 1536, 128, 512], wide: 4, high: 16 },
} as const;
type Card = keyof typeof CARDS;
const PICTURE = [4096, 2048] as const;
/** The picture behind everything: its upper edge, and how wide the band of nothing but leaves below that is, as parts of its height. */
const CROWNS = 0.985;
const BAND = 0.2;

/** One row of cards: how far out, how many, from how high up, how large, how much light gets there, and which ones. */
interface Row {
  far: number;
  spread: number;
  count: number;
  low: number;
  size: [number, number];
  light: number;
  cards: Card[];
}
const ROWS: Row[] = [
  { far: 28.9, spread: 0.7, count: 36, low: -0.12, size: [0.75, 1.1], light: 1, cards: ['ears', 'ferns', 'ears', 'shrubs', 'mixed', 'ferns', 'ears'] },
  { far: 30.9, spread: 0.7, count: 34, low: -0.2, size: [0.95, 1.35], light: 0.86, cards: ['mixed', 'shrubs', 'ferns', 'mixed', 'ears', 'shrubs'] },
  { far: 32.9, spread: 0.9, count: 34, low: -0.3, size: [0.85, 1.25], light: 0.74, cards: ['bananas', 'palms', 'leaves', 'dark', 'bananas', 'leaves', 'palms'] },
  // The crowns hang over the trunks, or one would see from the other side of the clearing that they end somewhere.
  { far: 33.9, spread: 0.7, count: 24, low: 12, size: [1.0, 1.35], light: 0.72, cards: ['branches', 'branches2', 'branches'] },
  { far: 34.8, spread: 1.6, count: 26, low: -0.3, size: [0.9, 1.3], light: 0.8, cards: ['trunk1', 'trunk2', 'trunk3', 'trunk4'] },
  { far: 36.5, spread: 0.8, count: 30, low: -0.3, size: [1.2, 1.6], light: 0.52, cards: ['leaves', 'dark', 'palms', 'leaves', 'dark', 'bananas'] },
  { far: 37.5, spread: 1.5, count: 20, low: 7.5, size: [1.0, 1.35], light: 0.66, cards: ['branches', 'branches2', 'branches'] },
  { far: 38.9, spread: 0.8, count: 22, low: 17, size: [1.25, 1.65], light: 0.6, cards: ['branches2', 'branches', 'branches'] },
  { far: 40.5, spread: 1.2, count: 24, low: -0.3, size: [1.1, 1.5], light: 0.5, cards: ['trunk3', 'trunk1', 'trunk2', 'trunk4'] },
  { far: 41.5, spread: 1.0, count: 20, low: 13.5, size: [1.2, 1.6], light: 0.62, cards: ['branches', 'branches', 'branches2'] },
  { far: 43.0, spread: 1.0, count: 26, low: -0.3, size: [1.6, 2.0], light: 0.38, cards: ['dark', 'leaves', 'dark', 'palms'] },
];

export function createJungle(pictures: { color: THREE.Texture; more: THREE.Texture; behind: THREE.Texture }): THREE.Group {
  const roll = createRoll(21);
  const count = ROWS.reduce((sum, row) => sum + row.count, 0);
  /** Place and turn; width (less than 0 in a mirror), height, light, and a number of its own; where it is in the picture. */
  const [places, sizes, rects] = [new Float32Array(count * 4), new Float32Array(count * 4), new Float32Array(count * 4)];
  let n = 0;
  for (const row of ROWS) {
    const start = roll() * 7;
    for (let i = 0; i < row.count; i += 1) {
      const angle = ((i + start + (roll() - 0.5) * 0.55) / row.count) * Math.PI * 2;
      const far = row.far + (roll() - 0.5) * 2 * row.spread;
      const name = row.cards[(i + Math.floor(roll() * 1.6)) % row.cards.length]!;
      const { at, wide, high } = CARDS[name];
      const size = row.size[0] + (row.size[1] - row.size[0]) * roll();
      places.set([Math.sin(angle) * far, row.low + (row.low > 1 ? (roll() - 0.5) * 2.5 : 0), Math.cos(angle) * far, angle + Math.PI + (roll() - 0.5) * 0.35], n * 4);
      sizes.set([wide * size * (roll() < 0.5 ? -1 : 1), high * size * (0.92 + roll() * 0.16), row.light * (0.86 + roll() * 0.28), roll()], n * 4);
      // A little inside the picture, or its neighbour shows at the edge.
      rects.set([(at[0] + 2) / PICTURE[0], (at[1] + 2) / PICTURE[1], (at[2] - 4) / PICTURE[0], (at[3] - 4) / PICTURE[1]], n * 4);
      n += 1;
    }
  }
  const plane = new THREE.PlaneGeometry(1, 1, 1, 5).translate(0, 0.5, 0);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', plane.getAttribute('position'));
  geometry.setAttribute('uv', plane.getAttribute('uv'));
  geometry.setIndex(plane.index);
  geometry.setAttribute('place', new THREE.InstancedBufferAttribute(places, 4));
  geometry.setAttribute('size', new THREE.InstancedBufferAttribute(sizes, 4));
  geometry.setAttribute('rect', new THREE.InstancedBufferAttribute(rects, 4));
  geometry.instanceCount = count;

  const corner: Formula = attribute('position', 'vec3');
  const place: Formula = attribute('place', 'vec4');
  const size: Formula = attribute('size', 'vec4');
  const rect: Formula = attribute('rect', 'vec4');
  const sin4 = sin(place.w);
  const cos4 = sin(place.w.add(Math.PI / 2));
  const right: Formula = vec3(cos4, 0, sin4.negate());
  const out: Formula = vec3(sin4, 0, cos4);
  // The tops move in the wind, each in its own time.
  const wind = sin(clock.mul(0.9).add(size.w.mul(40))).mul(0.6).add(sin(clock.mul(2.1).add(size.w.mul(90))).mul(0.3));
  const sway = corner.y.mul(corner.y).mul(size.y).mul(0.012).mul(wind);
  const at = place.xyz.add(right.mul(corner.x.mul(size.x).add(sway))).add(vec3(0, corner.y.mul(size.y), 0));

  const own: Formula = varying(size);
  const look: Formula = varying(vec2(rect.x.add(rect.z.mul((uv() as Formula).x)), rect.y.add(rect.w.mul((uv() as Formula).y.oneMinus()))));
  // Single leaves tremble.
  const tremble = vec2(sin(clock.mul(2.3).add(positionWorld.y.mul(3)).add(positionWorld.x.mul(2.1))), sin(clock.mul(1.7).add(positionWorld.z.mul(2.7)).add(positionWorld.y.mul(1.9)))).mul(0.00028);
  const where = look.add(tremble);
  const more: Formula = texture(pictures.more, where);
  const color = pow((texture(pictures.color, where) as Formula).rgb, vec3(2.2)).mul(vec3(1.9, 1.75, 2.5));
  const bend: Formula = more.yz.mul(2).sub(1);
  const facing: Formula = varying(out);
  const beside: Formula = varying(right);
  const normal = normalize(beside.mul(bend.x.mul(own.x.sign())).add(vec3(0, 1, 0).mul(bend.y)).add(facing.mul(max(float(1).sub(dot(bend, bend)), 0.05).sqrt())));

  // Where the sun stands in front of the plants it shines on them. Where it stands behind them it comes through the upper leaves.
  const front = smoothstep(-0.25, 0.55, dot(facing, sunWay).mul(1.5));
  const spots: Formula = canopy.sample(vec2(positionWorld.x.add(positionWorld.z.mul(0.7)), positionWorld.y.mul(1.3).add(positionWorld.z.mul(0.4))).div(CANOPY * 0.5)).b;
  const dapple = smoothstep(0.3, 0.6, spots);
  const high = smoothstep(2, 12, positionWorld.y);
  const direct = mix(high.mul(0.55).add(0.16), float(1), front).mul(dapple.mul(0.7).add(0.3)).mul(own.z);
  const facingSun = dot(normal, sunWay);
  const light = color.mul(
    sunlight.mul(direct).mul(max(facingSun, 0).mul(0.75).add(mix(float(0.55), float(0.25), front))).mul(mix(vec3(0.95, 1.05, 0.5), vec3(1), front))
      .add((around(normal) as Formula).mul(own.z).mul(0.62)),
  );
  // The pictures of the crowns end in a straight line. Near it there are fewer and fewer leaves, and each is there or not as a whole.
  const upper = smoothstep(0.5, 0.98, (uv() as Formula).y).mul(varying(smoothstep(1, 2, place.y)) as Formula);
  const thick = spots.mul(0.9).add(bend.x.mul(0.22)).add(bend.y.mul(0.14)).add(0.18);
  const there = smoothstep(0.32, 0.62, more.x).mul(smoothstep(-0.04, 0.04, thick.sub(upper)));
  // There is mist between the trees: each row is paler than the one before it.
  const misty: Formula = varying(smoothstep(31, 46, length(place.xz))).mul(0.42);
  const material = paint(mix(light, hazeAt(positionWorld).mul(1.1), misty), { alpha: there, cutout: true, double: true });
  material.positionNode = at;
  const cards = new THREE.Mesh(geometry, material);
  cards.frustumCulled = false;

  // The picture is 40 metres high, but the eye looks up higher when he stands up under a heap of men. From the crowns on it
  // goes on with a band of leaves, up and down again and again.
  const wall = new THREE.CylinderGeometry(47, 47, 100, 48, 1, true).translate(0, 47, 0);
  const tall = positionWorld.y.add(3).div(40);
  const over = max(tall.sub(CROWNS), 0);
  const fold = float(BAND).sub(abs(mod(over, BAND * 2).sub(BAND)));
  const picture: Formula = texture(pictures.behind, vec2((uv() as Formula).x.mul(4), max(min(tall, CROWNS).sub(fold), 0.004).oneMinus()));
  const back = paint(mix(pow(picture.rgb, vec3(2.2)).mul(2.2), hazeAt(positionWorld), smoothstep(0, 1, over).mul(0.5)));
  back.side = THREE.BackSide;
  const behind = new THREE.Mesh(wall, back);
  behind.frustumCulled = false;
  behind.renderOrder = 5;
  const group = new THREE.Group();
  group.add(cards, behind);
  return group;
}
