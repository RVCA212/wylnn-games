/**
 * The two rings under the thumbs. They are part of the same picture as the park, so they follow a thumb without
 * delay. The left one has a knob. In the right one is the skier from above: the hips in grey, the shoulders in
 * orange, as far as they are turned.
 */
import * as THREE from 'three/webgpu';
import { Fn, abs, attribute, clamp, max, mix, smoothstep, step, uint, uniform, uniformArray, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { Pads } from '../ride/thumbs';
import type { Formula } from './look';

export interface Overlay {
  mesh: THREE.Mesh;
  resize(width: number, height: number): void;
  /** `twist` in radians, `fold` from -1 to 1. */
  move(pads: Pads | null, twist: number, fold: number): void;
}

const INK = vec3(0.071, 0.086, 0.11);
const PAPER = vec3(0.957, 0.945, 0.918);
const HOT = vec3(1, 0.353, 0.122);
const HIP = vec3(0.788, 0.827, 0.871);

export function createOverlay(): Overlay {
  /** For each ring: its middle and its radius in points, and how much of it shows. */
  const places = [new THREE.Vector4(), new THREE.Vector4()];
  /** The stick, -1 to 1. */
  const sticks = [new THREE.Vector4(), new THREE.Vector4()];
  const place: Formula = uniformArray(places, 'vec4');
  const stick: Formula = uniformArray(sticks, 'vec4');
  const screen = uniform(new THREE.Vector2(844, 390));
  const turn = uniform(0);
  const lean = uniform(0);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 1].flatMap((i) => [-1, -1, i, 1, -1, i, 1, 1, i, -1, 1, i]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  const corner: Formula = attribute('position', 'vec3');
  const which = uint(corner.z.add(0.5));
  const mine: Formula = place.element(which);
  const large = mine.z.mul(1.3).add(4);
  const at: Formula = varying(corner.xy.mul(large) as Formula);
  const radius: Formula = varying(mine.z);
  const shown: Formula = varying(mine.w);
  const now: Formula = varying(stick.element(which).xy);
  const second: Formula = step(0.5, varying(corner.z));

  const material = new THREE.MeshBasicNodeMaterial();
  material.vertexNode = Fn(() => {
    const spot = mine.xy.add(vec2(corner.x, corner.y.negate()).mul(large)).div(screen).mul(2).sub(1);
    return vec4(spot.x, spot.y.negate(), 0, 1);
  })();
  material.fragmentNode = Fn(() => {
    const fill = (distance: Formula): Formula => smoothstep(0.6, -0.6, distance);
    const bar = (p: Formula, half: Formula, thick: Formula): Formula => vec2(max(abs(p.x).sub(half), 0), p.y).length().sub(thick);
    const spun = (angle: Formula): Formula => vec2(at.x.mul(angle.cos()).add(at.y.mul(angle.sin())), at.y.mul(angle.cos()).sub(at.x.mul(angle.sin())));
    const far: Formula = at.length();
    const unit = radius.div(50);
    const ring = fill(abs(far.sub(radius)).sub(1.3));
    const knobAt = at.sub(now.mul(radius)).length();
    // ---- left
    const knob = fill(knobAt.sub(radius.mul(0.46)));
    const under = smoothstep(7, 0, max(knobAt.sub(radius.mul(0.46)), 0)).mul(0.3);
    // ---- right
    const folded = vec2(0, (lean as Formula).mul(unit).mul(15));
    const hips = fill(bar(spun(turn.mul(-0.36)), unit.mul(19), unit.mul(3.5)));
    const cs = turn.negate();
    const p = at.sub(folded);
    const across = vec2(p.x.mul(cs.cos()).add(p.y.mul(cs.sin())), p.y.mul(cs.cos()).sub(p.x.mul(cs.sin())));
    const shoulders = fill(bar(across, unit.mul(33), unit.mul(4.5)));
    const head = fill(p.length().sub(unit.mul(8.5)));
    const dotRim = fill(knobAt.sub(unit.mul(7.4)));
    const dot = fill(knobAt.sub(unit.mul(5.4)));

    let color: Formula = INK;
    let alpha: Formula = max(fill(far.sub(radius)).mul(0.28), ring.mul(0.6));
    const put = (what: Formula, over: Formula): void => {
      const next = over.add(alpha.mul(over.oneMinus()));
      color = mix(color, what, clamp(over.div(max(next, 0.001)), 0, 1));
      alpha = next;
    };
    const first = second.oneMinus();
    put(vec3(0), under.mul(first));
    put(PAPER, knob.mul(first));
    put(HIP, hips.mul(second));
    put(HOT, shoulders.mul(second));
    put(PAPER, head.mul(second));
    put(INK, dotRim.mul(second));
    put(vec3(1), dot.mul(second));
    return vec4(color, alpha.mul(shown));
  })();
  material.transparent = true;
  material.depthTest = false;
  material.depthWrite = false;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 20;
  mesh.visible = false;
  const seen = [0, 0];
  return {
    mesh,
    resize(width, height) {
      screen.value.set(width, height);
    },
    move(pads, twist, fold) {
      mesh.visible = pads !== null;
      if (!pads) return;
      for (const [i, thumb, rest] of [[0, pads.left, pads.rest.left], [1, pads.right, pads.rest.right]] as const) {
        const { free } = thumb;
        seen[i]! += ((free ? 0.62 : 1) - seen[i]!) * 0.4;
        places[i]!.set(free ? rest.x : thumb.middleX, free ? rest.y : thumb.middleY, thumb.radius, seen[i]!);
        sticks[i]!.set(thumb.x, -thumb.y, 0, 0);
      }
      turn.value = -twist;
      lean.value = fold;
    },
  };
}
