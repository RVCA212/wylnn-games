/**
 * The gorilla on the screen: his skin with the face, and the fur over it. The fur is the same skin drawn many times,
 * each time a little further out, with holes between the hairs.
 */
import * as THREE from 'three/webgpu';
import { Fn, abs, attribute, cameraPosition, clamp, dot, float, fwidth, instanceIndex, max, mix, normalize, positionWorld, pow, smoothstep, sqrt, texture, uniform, uniformArray, varying, vec3, vec4 } from 'three/tsl';
import type { Unpacked } from '../world/pack';
import { around, bent, lit, paint, sunHere, sunWay, sunlight, type Formula } from './look';

export interface Bone {
  name: string;
  parent: number;
  from: [number, number, number];
  to: [number, number, number];
}
export interface GorillaNotes {
  bones: Bone[];
  /** The longest fur, and the widest way to an open mouth, in metres. */
  fur: number;
  roar: number;
}

export interface GorillaFigure {
  object: THREE.Group;
  /** `rows`: three rows of four numbers for each bone. `roar`: how wide the mouth is open. `swing`: where the fur is blown to. */
  show(rows: Float32Array, roar: number, swing: { x: number; y: number; z: number }): void;
  /** How many layers the fur has. */
  layers(count: number): void;
}

const MOST_LAYERS = 16;

export function createGorilla(model: Unpacked<GorillaNotes>, pictures: { skin: THREE.Texture; bumps: THREE.Texture; fur: THREE.Texture }): GorillaFigure {
  const { bones, fur: longest, roar: widest } = model.notes;
  const held = Array.from({ length: bones.length * 3 }, () => new THREE.Vector4());
  const rows: Formula = uniformArray(held, 'vec4');
  const mouth = uniform(0);
  const blown = uniform(new THREE.Vector3());
  const layered = uniform(MOST_LAYERS);

  /** The position and turns of a point of `name`, moved along with its bones. */
  const moved = () => {
    const bone: Formula = attribute('bones', 'uvec4');
    const share: Formula = attribute('weights', 'vec4');
    const row = (k: number): Formula =>
      rows.element(bone.x.mul(3).add(k)).mul(share.x).add(rows.element(bone.y.mul(3).add(k)).mul(share.y)).add(rows.element(bone.z.mul(3).add(k)).mul(share.z)).add(rows.element(bone.w.mul(3).add(k)).mul(share.w)).toVar();
    const [a, b, c] = [row(0), row(1), row(2)];
    const at: Formula = (attribute('position', 'vec3') as Formula).add((attribute('roar', 'vec4') as Formula).xyz.mul(widest).mul(mouth));
    return {
      at: vec3(dot(a, vec4(at, 1)), dot(b, vec4(at, 1)), dot(c, vec4(at, 1))),
      way: (v: Formula): Formula => normalize(vec3(dot(a.xyz, v), dot(b.xyz, v), dot(c.xyz, v))),
    };
  };
  const shape = (name: string, extra: Record<string, [THREE.TypedArray, number, boolean]>): THREE.BufferGeometry => {
    const geometry = name === 'fur' ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry();
    const put = (key: string, data: THREE.TypedArray, size: number, scaled = false) => geometry.setAttribute(key, new THREE.BufferAttribute(data, size, scaled));
    put('position', model.floats(`${name}.at`), 3);
    put('normal', model.whole<Int8Array>(`${name}.normal`), 4, true);
    put('bones', model.whole<Uint8Array>(`${name}.bones`), 4);
    put('weights', model.whole<Uint8Array>(`${name}.weights`), 4, true);
    put('roar', model.whole<Int16Array>(`${name}.roar`), 4, true);
    for (const [key, [data, size, scaled]] of Object.entries(extra)) put(key, data, size, scaled);
    geometry.setIndex(new THREE.BufferAttribute(model.whole<Uint16Array>(`${name}.faces`), 1));
    return geometry;
  };

  // ---- The skin

  const skinShape = shape('skin', { place: [model.whole('skin.uv'), 2, true], tone: [model.whole('skin.tone'), 4, false] });
  const skinMoved = moved();
  const place: Formula = varying(attribute('place', 'vec2'));
  const tone: Formula = varying(vec3((attribute('tone', 'uvec4') as Formula).xyz));
  const smooth: Formula = normalize(varying(skinMoved.way((attribute('normal', 'vec4') as Formula).xyz)));
  const painted: Formula = texture(pictures.skin, place);
  const naked = smoothstep(40, 60, tone.y);
  const eye = smoothstep(150, 170, tone.y);
  const bumpy: Formula = texture(pictures.bumps, place).xyz.mul(2).sub(1);
  const skinNormal = mix(smooth, bent(smooth, place, vec3(bumpy.xy.mul(1.25), bumpy.z)), naked);
  const seen = pow(tone.x.div(255), 0.8);
  const skinColor = mix(vec3(0.016, 0.014, 0.014), pow(painted.rgb, vec3(2.2)).mul(0.95), naked);
  const skin = paint(
    // The sun does not shine into his nose.
    lit({ color: skinColor, normal: skinNormal, sun: sunHere().mul(smoothstep(0.12, 0.4, seen)), open: seen, gloss: mix(naked.mul(0.17), float(1.4), eye), polish: mix(float(13), float(260), eye) }),
  );
  skin.positionNode = skinMoved.at;
  const skinMesh = new THREE.Mesh(skinShape, skin);
  skinMesh.frustumCulled = false;
  skinMesh.castShadow = true;
  // The sun only looks at layer 1.
  skinMesh.layers.enable(1);

  // ---- The fur

  const furShape = shape('fur', { place: [model.floats('fur.uv'), 2, false], comb: [model.whole('fur.comb'), 4, true], look: [model.whole('fur.look'), 4, true] }) as THREE.InstancedBufferGeometry;
  furShape.instanceCount = MOST_LAYERS;
  const furMoved = moved();
  const look: Formula = attribute('look', 'vec4');
  const layer: Formula = float(instanceIndex).add(1).div(layered);
  const out: Formula = furMoved.way((attribute('normal', 'vec4') as Formula).xyz).toVar();
  const comb: Formula = furMoved.way((attribute('comb', 'vec4') as Formula).xyz).toVar();
  const long = look.x.mul(longest).toVar();
  const lean = layer.mul(layer);
  const furPlace: Formula = varying(attribute('place', 'vec2'));
  const high: Formula = varying(layer);
  const looks: Formula = varying(look);
  const outward: Formula = normalize(varying(out));
  const hairWay: Formula = normalize(varying(mix(out, comb, layer.mul(0.55).add(0.35)) as Formula));

  const hair: Formula = texture(pictures.fur, furPlace);
  const far = cameraPosition.sub(positionWorld).length();
  // Fine hairs are thinner than a pixel from far away. There only the tufts count.
  const fine = smoothstep(9, 3, far);
  const reach = mix(hair.r.mul(1.25), hair.r, fine);
  const edge = max(fwidth(reach), 0.03);
  const covered = clamp(reach.sub(high.mul(0.86)).div(edge).add(0.5), 0, 1).mul(smoothstep(0.01, 0.05, looks.x));

  const light = Fn(() => {
    const silver = looks.y.mul(smoothstep(0.05, 0.75, hair.b.mul(0.55).add(hair.g.mul(0.45)).add(looks.y.mul(0.5)).sub(0.25)));
    const black = mix(vec3(0.011, 0.01, 0.0105), vec3(0.036, 0.031, 0.029), hair.g.mul(0.5).add(hair.b.mul(0.5)));
    const grey = mix(vec3(0.07, 0.071, 0.075), vec3(0.27, 0.27, 0.28), hair.b.mul(0.5).add(hair.g.mul(0.5)));
    const brown = mix(vec3(0.030, 0.014, 0.008), vec3(0.085, 0.038, 0.019), hair.g);
    const own = mix(mix(black, brown, looks.z.mul(0.85)), grey, silver);
    const sunny = sunHere();
    // Hairs shine across their length, and light comes round them from the side.
    const along = dot(hairWay, sunWay);
    const side = sqrt(max(float(1).sub(along.mul(along)), 0));
    const facing = clamp(dot(outward, sunWay).mul(0.72).add(0.28), 0, 1);
    const eyeWay = normalize(cameraPosition.sub(positionWorld));
    const half = dot(hairWay, normalize(eyeWay.add(sunWay)));
    const shine = pow(sqrt(max(float(1).sub(half.mul(half)), 0)), 42);
    const deep = mix(float(0.3), float(1), high.mul(high).mul(0.35).add(high.mul(0.65)));
    const rim = pow(float(1).sub(abs(dot(outward, eyeWay))), 3).mul(max(dot(eyeWay.negate(), sunWay).mul(0.5).add(0.5), 0)).mul(high);
    const direct = own.mul(facing.mul(side)).add(mix(vec3(0.045), own.mul(0.5), silver).mul(shine).mul(facing).mul(hair.g.mul(0.7).add(0.3))).add(own.mul(rim).mul(1.6).add(rim.mul(0.03)));
    return sunlight.mul(sunny).mul(direct).mul(deep).add(own.add(0.006).mul(around(outward)).mul(looks.w).mul(deep).mul(1.15));
  })();
  const fur = paint(light, { alpha: covered, cutout: true });
  fur.positionNode = furMoved.at.add(out.mul(long).mul(layer).mul(float(1).sub(layer.mul(0.42)))).add(comb.mul(long).mul(lean).mul(0.85)).add(blown.add(vec3(0, -0.25, 0)).mul(long).mul(lean).mul(0.6));
  const furMesh = new THREE.Mesh(furShape, fur);
  furMesh.frustumCulled = false;

  const object = new THREE.Group();
  object.add(skinMesh, furMesh);
  return {
    object,
    show(all, roar, swing) {
      for (let i = 0, at = 0; i < held.length; i += 1, at += 4) held[i]!.set(all[at]!, all[at + 1]!, all[at + 2]!, all[at + 3]!);
      mouth.value = roar;
      blown.value.set(swing.x, swing.y, swing.z);
    },
    layers(count) {
      furShape.instanceCount = Math.min(MOST_LAYERS, count);
      layered.value = furShape.instanceCount;
    },
  };
}
