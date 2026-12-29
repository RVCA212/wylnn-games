/**
 * The dial and the button on the glass. They are part of the same picture as the mountains, so they follow the
 * thumb without delay and cost the phone no layer of its own.
 */
import * as THREE from 'three/webgpu';
import { Fn, abs, atan, attribute, clamp, float, max, min, mix, mod, smoothstep, step, uniform, uniformArray, uint, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { Pads } from '../ui/pads';
import type { Formula } from './look';

/** What the button shows beside itself: how far the jump is loaded, and how far the flip has turned, in radians. */
export interface Gauges {
  charge: number;
  turned: number;
  /** A hand is on the board. */
  grab: boolean;
}

export interface Overlay {
  mesh: THREE.Mesh;
  resize(width: number, height: number): void;
  /** `shown` fades the controls in and out, 0 to 1. */
  move(pads: Pads, gauges: Gauges, shown: number): void;
}

const NAVY = vec3(0.17, 0.2, 0.27);
const YELLOW = vec3(1, 0.93, 0.33);
const INK = vec3(0.09, 0.11, 0.19);

export function createOverlay(): Overlay {
  /** For each control: its middle and its radius in points, and which one it is. */
  const places = [new THREE.Vector4(), new THREE.Vector4()];
  /** The knob or the slide of the thumb (x, y), and whether a thumb is on it. Then the visibility. */
  const states = [new THREE.Vector4(), new THREE.Vector4()];
  const place: Formula = uniformArray(places, 'vec4');
  const state: Formula = uniformArray(states, 'vec4');
  const screen = uniform(new THREE.Vector2(390, 844));
  const charge = uniform(0);
  const turned = uniform(0);
  const holding = uniform(0);

  const geometry = new THREE.BufferGeometry();
  const position: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < 2; i += 1) {
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) position.push(x, y, i);
    index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setIndex(index);

  const corner: Formula = attribute('position', 'vec3');
  const which = uint(corner.z.add(0.5));
  const mine: Formula = place.element(which);
  /** Points from the middle of the control, y up. The button is a little smaller while it is pressed. */
  const at: Formula = varying(corner.xy.mul(mine.z.add(12)));
  const radius: Formula = varying(mine.z);
  const now: Formula = varying(state.element(which));
  const second: Formula = varying(corner.z);

  const material = new THREE.MeshBasicNodeMaterial();
  material.vertexNode = Fn(() => {
    const spot = mine.xy.add(vec2(corner.x, corner.y.negate()).mul(mine.z.add(12))).div(screen).mul(2).sub(1);
    return vec4(spot.x, spot.y.negate(), 0, 1);
  })();
  material.fragmentNode = Fn(() => {
    /** 1 inside of a distance, with an edge as wide as a point. */
    const fill = (distance: Formula): Formula => smoothstep(0.55, -0.55, distance);
    /** The distance to a line from a to b that is 2 * r thick. */
    const line = (p: Formula, ax: Formula | number, ay: Formula | number, bx: Formula | number, by: Formula | number, r: Formula | number): Formula => {
      const a = vec2(ax as Formula, ay as Formula);
      const along = vec2(bx as Formula, by as Formula).sub(a);
      const from = p.sub(a);
      const t = clamp(from.dot(along).div(along.dot(along)), 0, 1);
      return from.sub(along.mul(t)).length().sub(r as Formula);
    };
    const far = at.length();
    const unit = radius.div(49);
    // ---- The plate, the same for both: dark glass with a fine white ring.
    const plate = fill(far.sub(radius));
    const ring = fill(abs(far.sub(radius.sub(1.6))).sub(0.85));
    const shade = smoothstep(12, 0, max(far.sub(radius), 0)).mul(0.2);

    // ---- The dial: ticks above and below, an arrow at each side, and the knob.
    const angle = atan(at.x, abs(at.y));
    const stroke = 0.135;
    const beside = abs(mod(angle.add(stroke / 2), stroke).sub(stroke / 2)).mul(far);
    const inTicks = step(abs(angle), stroke * 4.5).mul(step(radius.mul(0.8), far)).mul(step(far, radius.mul(0.89)));
    const ticks = smoothstep(1.05, 0.35, beside).mul(inTicks).mul(0.75);
    const mirrored = vec2(abs(at.x), abs(at.y));
    const arrow = fill(line(mirrored, radius.mul(0.735), 0, radius.mul(0.635), radius.mul(0.125), unit.mul(1.55)));
    const toward = smoothstep(0.08, 0.3, now.x.mul(at.x.sign()).div(radius.mul(0.6)));
    const knobAt = at.sub(vec2(now.x, 0));
    const knobFar = knobAt.length();
    const knobRadius = radius.mul(0.385);
    const knob = fill(knobFar.sub(knobRadius));
    const under = smoothstep(9, -2, at.sub(vec2(now.x, -2.5)).length().sub(knobRadius)).mul(0.42);
    const grip: Formula = max(max(line(knobAt, 0, -4.4, 0, 4.4, 0.75).negate(), line(knobAt, -4.2, -4.4, -4.2, 4.4, 0.75).negate()), line(knobAt, 4.2, -4.4, 4.2, 4.4, 0.75).negate());
    const grips = smoothstep(-0.5, 0.5, grip);
    const knobColor = mix(mix(vec3(1, 1, 1), YELLOW, now.z), INK, grips.mul(0.8)).mul(smoothstep(knobRadius, knobRadius.mul(0.2), knobFar).mul(0.04).add(0.97));
    let dial: Formula = mix(NAVY, vec3(1, 1, 1), ticks);
    dial = mix(dial, mix(vec3(1, 1, 1), YELLOW, toward), arrow);
    dial = mix(dial, vec3(0.03, 0.04, 0.08), under);
    dial = mix(dial, knobColor, knob);

    // ---- The button: an arrow that goes round, and turns with the flip, over the word FLIP in slanted letters.
    const s = radius.div(44);
    const press = now.z;
    const p = at.div(s);
    const icon = p.sub(vec2(0, 11.5));
    const [c0, s0] = [turned.cos(), turned.sin()];
    const spun = vec2(icon.x.mul(c0).add(icon.y.mul(s0)), icon.y.mul(c0).sub(icon.x.mul(s0)));
    const round = atan(spun.y, spun.x);
    // The arc is open at the lower left, and its arrow is at the upper left.
    const open = step(-2.45, round).mul(step(round, 2.62));
    const arc = abs(spun.length().sub(12.6)).sub(1.75);
    const tipA = line(spun, -11.2, 6.4, -11.9, 13.2, 1.7);
    const tipB = line(spun, -11.2, 6.4, -4.4, 6.0, 1.7);
    const dash = line(spun, -4.6, -1.8, 4.6, 1.8, 1.75);
    const drawn = max(max(fill(arc).mul(open), fill(min(tipA, tipB))), fill(dash));
    const lean = (x: Formula, y: Formula): Formula => vec2(x.sub(y.mul(0.24)), y);
    const letters = lean(p.x, p.y.add(18.2));
    const bar = (ax: number, ay: number, bx: number, by: number): Formula => {
      const middle = vec2((ax + bx) / 2, (ay + by) / 2);
      const half = vec2(Math.abs(bx - ax) / 2, Math.abs(by - ay) / 2);
      const q = abs(letters.sub(middle)).sub(half);
      return max(q.x, q.y);
    };
    let word: Formula = bar(-17.2, -5.4, -14.1, 5.4);
    for (const [ax, ay, bx, by] of [[-17.2, 2.7, -9.2, 5.4], [-17.2, -1.7, -10.4, 0.9], [-7.0, -5.4, -3.9, 5.4], [-7.0, -5.4, 0.2, -2.7], [2.2, -5.4, 5.3, 5.4], [8.0, -5.4, 11.1, 5.4]] as const) word = min(word, bar(ax, ay, bx, by));
    // The bowl of the P.
    const bowl = max(abs(vec2(max(letters.x.sub(12.2), 0), letters.y.sub(1.7)).length().sub(2.45)).sub(1.35), float(9.5).sub(letters.x));
    const written = max(fill(word), fill(bowl));
    const front = max(drawn, written);
    const color = mix(NAVY, YELLOW, press.mul(0.94));
    let button: Formula = mix(color, mix(vec3(1, 1, 1), INK, press.mul(0.95)), front);
    // The thumb slides out for a grab: a dot shows where to.
    const thumb = clamp(now.xy.length(), 0, 1);
    const spot = fill(at.sub(now.xy.div(max(now.xy.length(), 0.01)).mul(radius.sub(7))).length().sub(3.6)).mul(smoothstep(0.25, 0.55, thumb)).mul(press);
    button = mix(button, mix(INK, vec3(0.95, 0.35, 0.1), holding), spot);

    // The ring fills while the jump is loaded, from below to both sides.
    const filled = step(float(Math.PI).sub(abs(atan(at.x, at.y))), charge.mul(Math.PI)).mul(second).mul(step(0.01, charge));
    const load = fill(abs(far.sub(radius.add(4.4))).sub(2.1)).mul(filled);

    const inside = mix(dial, button, second);
    const glass = mix(float(0.86), float(0.97), max(max(ticks.max(arrow), knob).mul(float(1).sub(second)), max(front, press).mul(second)));
    const alpha = max(plate.mul(glass), shade.mul(float(1).sub(plate)));
    let out: Formula = mix(vec3(0.02, 0.03, 0.07), inside, plate);
    out = mix(out, vec3(1, 1, 1), ring);
    const cover = max(max(alpha, ring.mul(0.95)), load);
    const seen: Formula = mix(out, YELLOW, load as Formula);
    return vec4(seen, cover.mul(now.w));
  })();
  material.transparent = true;
  material.depthTest = false;
  material.depthWrite = false;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 20;
  let pressed = 0;
  let held = 0;
  return {
    mesh,
    resize(width, height) {
      screen.value.set(width, height);
    },
    move(pads, gauges, shown) {
      mesh.visible = shown > 0.01;
      if (!mesh.visible) return;
      pressed += ((pads.pressing === null ? 0 : 1) - pressed) * 0.5;
      held += ((pads.steering === null ? 0 : 1) - held) * 0.5;
      places[0]!.set(pads.dialX, pads.dialY, pads.dialRadius, 0);
      states[0]!.set(pads.knob, 0, held, shown);
      places[1]!.set(pads.flipX, pads.flipY, pads.flipRadius * (1 - 0.05 * pressed), 1);
      states[1]!.set(pads.slideX, pads.slideY, pressed, shown);
      charge.value = gauges.charge;
      turned.value = gauges.turned;
      holding.value = gauges.grab ? 1 : 0;
    },
  };
}
