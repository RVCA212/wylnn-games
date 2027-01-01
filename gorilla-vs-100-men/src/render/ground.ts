/** The ground of the clearing: churned mud in the middle, short grass around it, and the picture that says where what is. */
import * as THREE from 'three/webgpu';
import { cos, float, mix, normalize, positionWorld, pow, sin, smoothstep, texture, vec2, vec3 } from 'three/tsl';
import { CANOPY, canopy, lit, paint, sunHere, type Formula } from './look';

/** The pictures of mud and grass are this many metres wide. */
const MUD = 3.4;
const GRASS = 3.0;
/** The ground is a circle of this many metres to each side. */
const WIDE = 62;

export interface GroundPictures {
  mud: THREE.Texture;
  mudMore: THREE.Texture;
  grass: THREE.Texture;
  grassMore: THREE.Texture;
}

/** A picture that is turned a bit, so that its lines do not run along with the walls. */
export const turned = (at: Formula, angle: number, wide: number): Formula => vec2(at.x.mul(cos(float(angle))).sub(at.y.mul(sin(float(angle)))), at.x.mul(sin(float(angle))).add(at.y.mul(cos(float(angle))))).div(wide);

/** The color of mud from its picture. The place where that was taken has redder earth than a jungle. */
export const mudColor = (color: Formula): Formula => pow(color, vec3(2.2)).mul(vec3(0.76, 1.0, 1.3));

export function createGround({ mud, mudMore, grass, grassMore }: GroundPictures): THREE.Mesh {
  const at: Formula = positionWorld.xz;
  const map: Formula = canopy.sample(at.div(CANOPY).add(0.5));
  const mudAt = turned(at, 0.5, MUD);
  const grassAt = turned(at, -0.3, GRASS);
  const dirt: Formula = texture(mud, mudAt).rgb;
  const dirtMore: Formula = texture(mudMore, mudAt);
  // The same mud once more, much larger: it hides that the picture repeats.
  const large: Formula = texture(mud, turned(at, 1.7, MUD * 4.7)).rgb;
  const green: Formula = texture(grass, grassAt).rgb;
  const greenMore: Formula = texture(grassMore, grassAt);

  const tone = map.b.sub(0.5);
  // Grass stands out of the mud where it is high, and mud lies on the grass where that is low.
  const muddy = smoothstep(0.40, 0.62, map.g.add(dirtMore.b.sub(greenMore.b).mul(0.42)).add(tone.mul(0.22)));
  const dirtLight = mudColor(dirt).mul(large.g.mul(1.7).add(0.3)).mul(tone.mul(0.9).add(1.02));
  const greenLight = mix(pow(green, vec3(2.2)).mul(vec3(1.4, 1.2, 2.2)), pow(green, vec3(2.2)).mul(vec3(2.2, 1.44, 2.4)), smoothstep(-0.02, 0.36, tone)).mul(tone.mul(0.35).add(1.02));
  const color = mix(greenLight, dirtLight, muddy);

  const bumps: Formula = mix(greenMore.xy.mul(2).sub(1).mul(0.9), dirtMore.xy.mul(2).sub(1).mul(1.6), muddy);
  // In the pictures right is right and up is up. On the ground up is away from us, which is minus z. And both are turned.
  const turn = (v: Formula, angle: number): Formula => vec2(v.x.mul(Math.cos(angle)).add(v.y.mul(Math.sin(angle))), v.y.mul(Math.cos(angle)).sub(v.x.mul(Math.sin(angle))));
  const flat: Formula = mix(turn(vec2(bumps.x, bumps.y.negate()), -0.3), turn(vec2(bumps.x, bumps.y.negate()), 0.5), muddy);
  const normal = normalize(vec3(flat.x, 1, flat.y));
  const open = mix(greenMore.b.mul(0.7).add(0.45), dirtMore.b.mul(0.9).add(0.35), muddy);
  const made = paint(lit({ color, normal, sun: sunHere(), open, gloss: muddy.mul(0.16).mul(smoothstep(0.3, -0.3, tone)), polish: float(26) }));
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(WIDE, 48).rotateX(-Math.PI / 2), made);
  mesh.frustumCulled = false;
  return mesh;
}
