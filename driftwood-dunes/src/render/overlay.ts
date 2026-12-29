/**
 * What lies flat on the picture: the swing meter, and the dark that covers a cut from one camera to the next.
 * They are part of the same picture as the course, so the meter is never a frame behind the swing it shows.
 */
import * as THREE from 'three/webgpu';
import { Fn, abs, attribute, clamp, exp, float, length, max, min, mix, select, smoothstep, uniform, uniformArray, uint, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { Formula } from './look';

/** The meter as the screen shows it. Places and sizes are in screen points. */
export interface MeterPicture {
  /** The middle of the bar, and its size. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** How visible it is, from 0 to 1. */
  shown: number;
  /** How far the bar is filled: the power of the backswing, up to 1.1. */
  power: number;
  /** The power to go for, and how close counts as on it. */
  target: number;
  snap: number;
  /** Where the line is on its way down: 0 at the top, 1 at the ball, more when the tap is late. Below 0: no line. */
  cursor: number;
  /** How wide the window for the strike is, as a share of the way down, and the share of it that is perfect. */
  window: number;
  perfect: number;
  /** Where the line was when the tap came, and how good that was: 0 is perfect, 1 a miss. Below 0: no tap yet. */
  tapped: number;
  grade: number;
}

export interface Overlay {
  mesh: THREE.Mesh;
  resize(width: number, height: number): void;
  curtain(dark: number): void;
  meter(picture: MeterPicture | null): void;
}

/** Where the ball is on the bar, from 0 at the left to 1: the power grows to the right of it, late strikes fall to the left. */
export const METER_BALL = 0.24;
/** The meter goes on past full power this far: see `MOST_POWER`. */
const MOST = 1.1;

/** Where a power is on the bar, from 0 to 1. */
export function powerPlace(power: number): number {
  return METER_BALL + (power / MOST) * (1 - METER_BALL);
}

export function createOverlay(): Overlay {
  /** The middle and half the size of each shape, in points: the dark, then the meter. */
  const places = [new THREE.Vector4(0, 0, 1, 1), new THREE.Vector4(0, 0, 1, 1)];
  const place: Formula = uniformArray(places, 'vec4');
  const screen = uniform(new THREE.Vector2(1, 1));
  const dark = uniform(0);
  /** Shown, power, target, snap. Then cursor, window, perfect, and the tap. Then the grade of the tap. */
  const bar = uniform(new THREE.Vector4(0, 0, 0, 0));
  const swing = uniform(new THREE.Vector4(-1, 0.2, 0.2, -1));
  const grade = uniform(0);
  /** The size of the bar itself, in points. */
  const size = uniform(new THREE.Vector2(1, 1));

  const position: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < 2; i += 1) {
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) position.push(x, y, i);
    index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setIndex(index);

  const corner: Formula = attribute('position', 'vec3');
  const mine: Formula = place.element(uint(corner.z.add(0.5)));
  /** Points from the middle of the shape, to the right and down. */
  const at: Formula = varying(corner.xy.mul(mine.zw));
  const which: Formula = varying(corner.z);

  const material = new THREE.MeshBasicNodeMaterial();
  material.vertexNode = Fn(() => {
    const spot = mine.xy.add(corner.xy.mul(mine.zw)).div(screen).mul(2).sub(1);
    return vec4(spot.x, spot.y.negate(), 0, 1);
  })();
  material.fragmentNode = Fn(() => {
    const half: Formula = size.mul(0.5);
    const round = half.y;
    // How far outside the bar with its round ends, in points.
    const corner2: Formula = abs(at).sub(half).add(round);
    const out = length(max(corner2, 0)).add(min(max(corner2.x, corner2.y), 0)).sub(round);
    const inside = float(1).sub(smoothstep(-0.7, 0.7, out));
    const edge = float(1).sub(smoothstep(0.4, 1.5, abs(out.add(1))));
    /** From 0 at the left end of the bar to 1. */
    const u = at.x.div(size.x).add(0.5);
    const place1 = (power: Formula): Formula => power.div(MOST).mul(1 - METER_BALL).add(METER_BALL);
    /** A line up and down the bar at a place: 1 on it. */
    const line = (where: Formula, wide: number): Formula => float(1).sub(smoothstep(wide - 0.6, wide + 0.6, abs(u.sub(where)).mul(size.x)));
    const tall = (reach: number): Formula => float(1).sub(smoothstep(reach - 0.7, reach + 0.7, abs(at.y).sub(half.y)));
    const full = place1(float(1));
    const filled = place1(bar.y);
    const going = swing.x.greaterThanEqual(0);

    // The track, red where the swing is harder than full.
    let color: Formula = mix(vec3(0.03, 0.07, 0.06), vec3(0.42, 0.08, 0.05), smoothstep(full.sub(0.004), full.add(0.004), u));
    let alpha: Formula = inside.mul(0.66);
    // The power: white, then gold near full.
    const fill = clamp(u.sub(METER_BALL).mul(size.x).add(0.5), 0, 1).mul(clamp(filled.sub(u).mul(size.x).add(0.5), 0, 1)).mul(inside);
    const power = mix(vec3(0.94, 0.95, 0.9), vec3(1, 0.78, 0.2), smoothstep(0.55, 1, u.sub(METER_BALL).div(full.sub(METER_BALL))));
    const hot = mix(power, vec3(1, 0.32, 0.2), smoothstep(full.sub(0.002), full.add(0.002), u));
    color = mix(color, hot, fill.mul(select(going, 0.5, 0.95)));
    alpha = max(alpha, fill.mul(0.95));

    // Round the ball: the window for the strike, and the best of it.
    const off = abs(u.sub(METER_BALL));
    const window = swing.y.mul(1 - METER_BALL);
    const good = float(1).sub(smoothstep(window.sub(0.004), window.add(0.004), off)).mul(inside);
    const best = float(1).sub(smoothstep(window.mul(swing.z).sub(0.003), window.mul(swing.z).add(0.003), off)).mul(inside);
    const lively = select(going, 1, 0.55);
    color = mix(color, vec3(0.16, 0.62, 0.5), good.mul(0.62).mul(lively));
    color = mix(color, vec3(0.62, 1, 0.78), best.mul(0.95).mul(lively));
    alpha = max(alpha, good.mul(0.8));
    const ballLine = line(float(METER_BALL), 1).mul(inside);
    color = mix(color, vec3(1), ballLine);
    alpha = max(alpha, ballLine);

    // The power to go for: a notch through the bar, and the room round it that counts.
    const targetAt = place1(bar.z);
    const near = float(1).sub(smoothstep(bar.w.div(MOST).mul(1 - METER_BALL), bar.w.div(MOST).mul(1 - METER_BALL).add(0.004), abs(u.sub(targetAt)))).mul(inside);
    color = mix(color, vec3(1), near.mul(0.3));
    const notch = line(targetAt, 1.4).mul(tall(5));
    color = mix(color, vec3(1, 0.86, 0.3), notch);
    alpha = max(alpha, notch);

    // The line that comes down to the ball.
    const cursorAt = float(1).sub(swing.x.mul(1 - METER_BALL));
    const cursor = line(cursorAt, 1.7).mul(tall(6)).mul(select(going, 1, 0));
    const glow = exp(abs(u.sub(cursorAt)).mul(size.x).div(7).pow(2).negate()).mul(inside).mul(select(going, 0.5, 0));
    color = mix(color, vec3(1), max(cursor, glow));
    alpha = max(alpha, max(cursor, glow.mul(0.8)));

    // Where the tap came.
    const tapAt = float(1).sub(swing.w.mul(1 - METER_BALL));
    const tap = line(tapAt, 2).mul(tall(7)).mul(select(swing.w.greaterThanEqual(0), 1, 0));
    const verdict = mix(mix(vec3(0.35, 1, 0.55), vec3(1, 0.85, 0.25), smoothstep(0, 0.5, grade)), vec3(1, 0.3, 0.22), smoothstep(0.5, 1, grade));
    color = mix(color, verdict, tap);
    alpha = max(alpha, tap);
    color = mix(color, vec3(1, 0.98, 0.92), edge.mul(0.5).mul(float(1).sub(max(tap, cursor))));
    alpha = max(alpha, edge.mul(0.5));

    const meter = vec4(color, alpha.mul(bar.x));
    return select(which.lessThan(0.5), vec4(0.02, 0.06, 0.05, dark), meter);
  })();
  material.transparent = true;
  // The corners go round the other way once the picture's up and down are swapped.
  material.side = THREE.DoubleSide;
  material.depthTest = false;
  material.depthWrite = false;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;

  return {
    mesh,
    resize(width, height) {
      screen.value.set(width, height);
      places[0]!.set(width / 2, height / 2, width / 2, height / 2);
    },
    curtain(amount) {
      dark.value = Math.max(0, Math.min(1, amount));
    },
    meter(picture) {
      if (!picture || picture.shown <= 0.01) {
        bar.value.x = 0;
        places[1]!.set(-100, -100, 1, 1);
        return;
      }
      places[1]!.set(picture.x, picture.y, picture.width / 2 + 4, picture.height / 2 + 9);
      size.value.set(picture.width, picture.height);
      bar.value.set(picture.shown, picture.power, picture.target, picture.snap);
      swing.value.set(picture.cursor, picture.window, picture.perfect, picture.tapped);
      grade.value = picture.grade;
    },
  };
}

void vec2;
