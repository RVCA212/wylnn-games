/**
 * All that is on the glass: the clock, the speed, the way down and the controls. They change with every picture, so they
 * are part of it: the phone has no text to lay out while the racer flies by, and the knob follows the thumb without delay.
 */
import * as THREE from 'three/webgpu';
import { Fn, attribute, clamp, float, mix, step, texture, uniform, varying, vec2, vec4 } from 'three/tsl';
import { clamp01, mix as blend } from '../math/numbers';
import type { Dials } from '../sim/hud';
import type { Call } from '../sim/show';
import { gapText, timeText } from '../sim/words';
import { lay, wideOf } from '../ui/lay';
import { LETTERS, SHEET, type Face } from '../ui/letters';
import type { Pads } from '../ui/pads';
import { COLORS, fromHex } from '../ui/theme';
import { bothSides, type Formula } from './look';

/** Where things are, in points: the middle of the clock and of the speed with the upper edge of both, and the ends of the way. */
export interface DashPlace {
  clockX: number;
  speedX: number;
  top: number;
  wayX: number;
  wayTop: number;
  wayLow: number;
  /** 1 on a phone of the usual size. */
  size: number;
}

/** What the thumbs do, and what the button is good for now, see `callOf` in `sim/show.ts`. `shown` fades the controls in and out, 0 to 1. */
export interface Controls {
  pads: Pads;
  call: Call | null;
  /** From -1, to the left, to 1. */
  steer: number;
  /** The skis are off the snow. */
  air: boolean;
  shown: number;
}

export interface Dash {
  mesh: THREE.Mesh;
  resize(width: number, height: number): void;
  move(dials: Dials, place: DashPlace, controls: Controls): void;
}

type Color = readonly [number, number, number];
const share = (hex: string): Color => fromHex(hex).map((value) => value / 255) as unknown as Color;
const [INK, WHITE, ORANGE, ICE, AHEAD, BEHIND] = [share(COLORS.ink), share(COLORS.white), share(COLORS.orange), share(COLORS.ice), share(COLORS.ahead), share(COLORS.behind)];
const GREEN: Color = [0.24, 0.78, 0.4];
const MOST = 110;
/** The ring round the button is so much bigger than it while it is open. */
const RING = 1.8;

export function createDash(letters: THREE.Texture): Dash {
  const geometry = new THREE.BufferGeometry();
  const spot = new THREE.BufferAttribute(new Float32Array(MOST * 8), 2);
  /**
   * Where it is on the picture of the letters; for a disc, from -1 to 1 across it. Then what it is: 0 full, 1 a letter,
   * 2 a disc, and from there on a ring that is so much thicker than nothing. The last one is how big a disc is.
   */
  const look = new THREE.BufferAttribute(new Float32Array(MOST * 16), 4);
  const tint = new THREE.BufferAttribute(new Float32Array(MOST * 16), 4);
  for (const one of [spot, look, tint]) one.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MOST * 12), 3));
  geometry.setAttribute('spot', spot);
  geometry.setAttribute('look', look);
  geometry.setAttribute('tint', tint);
  geometry.setIndex(Array.from({ length: MOST }, (_, i) => [0, 1, 2, 2, 1, 3].map((k) => i * 4 + k)).flat());

  const screen = uniform(new THREE.Vector2(390, 844));
  const material = new THREE.MeshBasicNodeMaterial();
  material.vertexNode = Fn(() => {
    const at: Formula = (attribute('spot', 'vec2') as Formula).div(screen).mul(2).sub(1);
    return vec4(at.x, at.y.negate(), 0, 1);
  })();
  material.fragmentNode = Fn(() => {
    const seen: Formula = varying(attribute('look', 'vec4'));
    const color: Formula = varying(attribute('tint', 'vec4'));
    const letter: Formula = (texture(letters, clamp(seen.xy, 0, 1)) as Formula).a;
    // Points from the edge of the disc inward.
    const deep = float(1).sub(vec2(seen.xy).length()).mul(seen.w);
    const thick = seen.z.sub(2);
    const disc = clamp(deep.add(0.5), 0, 1).sub(clamp(deep.sub(thick).add(0.5), 0, 1).mul(step(0.01, thick)));
    const cover = mix(mix(float(1), letter, step(0.5, seen.z)), disc, step(1.5, seen.z));
    return vec4(color.rgb, color.a.mul(cover));
  })();
  material.transparent = true;
  material.depthTest = false;
  material.depthWrite = false;
  bothSides(material);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 21;

  let count = 0;
  /** Four corners: upper left, upper right, lower left, lower right. */
  const quad = (x: readonly number[], y: readonly number[], kind: number, [r, g, b]: Color, alpha: number, u: readonly number[] = [0, 0, 0, 0], v: readonly number[] = u, radius = 0): void => {
    if (count >= MOST) return;
    for (let i = 0; i < 4; i += 1) {
      const at = count * 4 + i;
      spot.setXY(at, x[i]!, y[i]!);
      look.setXYZW(at, u[i]!, v[i]!, kind, radius);
      tint.setXYZW(at, r, g, b, alpha);
    }
    count += 1;
  };
  const box = (x: number, y: number, wide: number, high: number, color: Color, alpha: number): void => quad([x, x + wide, x, x + wide], [y, y, y + high, y + high], 0, color, alpha);
  const plate = (middle: number, y: number, wide: number, high: number, color: Color, alpha: number): void => {
    const [left, right, lean] = [middle - wide / 2, middle + wide / 2, (SHEET.lean * high) / 2];
    quad([left + lean, right + lean, left - lean, right - lean], [y, y, y + high, y + high], 0, color, alpha);
  };
  /** A disc, or with `thick` only a ring that is so many points wide. */
  const disc = (x: number, y: number, radius: number, color: Color, alpha: number, thick = 0): void => {
    const far = radius + 1;
    const edge = far / radius;
    quad([x - far, x + far, x - far, x + far], [y - far, y - far, y + far, y + far], 2 + thick, color, alpha, [-edge, edge, -edge, edge], [-edge, -edge, edge, edge], radius);
  };
  /** Words whose capitals are `size` points high. `x` is their left end, `y` is their foot. */
  const write = (words: string, x: number, y: number, size: number, color: Color, alpha: number, face: Face = 'heavy'): void => {
    const { cap, over, line } = LETTERS[face];
    const k = size / cap;
    lay(words, face, face === 'heavy', ([px, py, cell, before], at) => {
      const [left, top] = [x + (at - before) * k, y - (cap + over) * k];
      const [right, low] = [left + cell * k, top + line * k];
      const [u0, v0, u1, v1] = [px / SHEET.wide, py / SHEET.high, (px + cell) / SHEET.wide, (py + line) / SHEET.high];
      quad([left, right, left, right], [top, top, low, low], 1, color, alpha, [u0, u1, u0, u1], [v0, v0, v1, v1]);
    });
  };
  const middle = (words: string, x: number, y: number, size: number, color: Color, alpha: number, face: Face = 'heavy'): void => write(words, x - wideOf(words, size, face, face === 'heavy') / 2, y, size, color, alpha, face);
  /** The sign for straight on: the one for left, turned by a quarter round its middle. */
  const upward = (x: number, y: number, size: number, color: Color, alpha: number): void => {
    middle('<', x, y + size / 2, size, color, alpha, 'plain');
    for (let at = (count - 1) * 4; at < count * 4; at += 1) spot.setXY(at, x - (spot.getY(at) - y), y + (spot.getX(at) - x));
  };
  const mixed = (a: Color, b: Color, t: number): Color => [blend(a[0], b[0], t), blend(a[1], b[1], t), blend(a[2], b[2], t)];

  /** How far the button is lit for a jump and for a landing, how far down it is, and since when it beats. They change softly. */
  const lit = { jump: 0, land: 0, now: 0, down: 0, brake: 0, beat: 0, open: 1 };
  const near = (key: keyof typeof lit, goal: number, rate = 0.4): number => (lit[key] += (goal - lit[key]) * rate);

  /** A round button of dark glass with a light rim. `on` lights it up. */
  const button = (x: number, y: number, radius: number, alpha: number, on = 0, color: Color = INK, full = 0): void => {
    disc(x, y, radius, mixed(mixed(INK, color, full), WHITE, on), blend(blend(0.44, 0.92, full), 0.8, on) * alpha);
    disc(x, y, radius, WHITE, 0.62 * alpha, 1.6);
  };
  const controlsOf = ({ pads, call, steer, air, shown }: Controls): void => {
    const [jump, land] = [near('jump', call?.kind === 'jump' ? 1 : 0), near('land', call?.kind === 'land' ? 1 : 0)];
    const [now, down, brake] = [near('now', call?.kind === 'land' && call.now ? 1 : 0, 0.6), near('down', pads.jumping === null ? 0 : 1, 0.5), near('brake', pads.braking === null ? 0 : 1, 0.5)];
    if (call) lit.open = call.open;
    lit.beat += 0.35;
    if (shown < 0.01) return;
    const unit = pads.baseRadius / 74;
    // ---- The stick: a plate, the knob under the thumb, and over both a sign for left, straight and right. The sign of the way it goes lights up.
    const { restX, restY, baseRadius, knobRadius } = pads;
    button(restX, restY, baseRadius, shown);
    button(restX + pads.thumb, restY + pads.thumbY, knobRadius, shown, pads.steering === null ? 0.55 : 1);
    const [cap, out] = [15 * unit, baseRadius - 15 * unit];
    for (const hand of [-1, 1]) {
      const on = clamp01(hand * steer * 1.8);
      middle(hand < 0 ? '<' : '>', restX + hand * out, restY + cap / 2, cap, mixed(WHITE, ORANGE, on), (0.6 + 0.4 * on) * shown, 'plain');
    }
    const straight = pads.steering !== null && steer === 0 ? 1 : 0;
    upward(restX, restY - out, cap, mixed(WHITE, ORANGE, straight), (0.6 + 0.4 * straight) * shown);
    button(pads.brakeX, pads.brakeY, pads.brakeRadius, shown, brake * 0.72);
    middle('Brake', pads.brakeX, pads.brakeY + 4.6 * unit, 9.2 * unit, mixed(WHITE, INK, brake), shown, 'plain');
    // It beats while it calls for a jump.
    const radius = pads.jumpRadius * (1 - 0.05 * down + 0.04 * jump * Math.sin(lit.beat));
    button(pads.jumpX, pads.jumpY, radius, shown, down * 0.72, mixed(ORANGE, GREEN, now), Math.max(jump, land));
    // Its own ring closes with the one on the snow.
    if (land > 0.02) disc(pads.jumpX, pads.jumpY, radius * (1 + lit.open * (RING - 1)) + 4, mixed(ORANGE, GREEN, now), land * shown, 4.5);
    middle(air && land > 0.5 ? 'Land' : 'Jump', pads.jumpX, pads.jumpY + 6.6 * unit, 13.2 * unit, mixed(WHITE, INK, down), shown, 'plain');
  };

  return {
    mesh,
    resize(width, height) {
      screen.value.set(width, height);
    },
    move({ millis, gap, best, speed, unit, at, ghost, lost, stopped, shown, dials }, { clockX, speedX, top, wayX, wayTop, wayLow, size }, controls) {
      count = 0;
      mesh.visible = shown > 0.01 || controls.shown > 0.01;
      if (!mesh.visible) return;
      const glass = 0.76;
      // ---- The clock, and under it the time to beat, and then the gap to it.
      const big = size * (1 + 0.3 * stopped);
      const time = timeText(millis);
      const cap = 24 * big;
      const wide = wideOf(time, cap, 'heavy', true);
      const plateWide = Math.max(172 * big, wide + 44 * big);
      plate(clockX, top, plateWide, 49 * big, INK, glass * shown);
      middle(time, clockX, top + 36.5 * big, cap, WHITE, shown);
      const words = gap !== null ? gapText(gap) : best !== null ? `Best ${timeText(best)}` : null;
      if (words) {
        const y = top + 49 * big + 4 * size;
        const x = clockX - (SHEET.lean * 40 * size) / 2;
        plate(x, y, Math.max(74 * size, wideOf(words, 11.5 * size, 'heavy', true) + 26 * size), 24 * size, INK, glass * shown);
        middle(words, x, y + 17.6 * size, 11.5 * size, gap === null || Math.abs(gap) < 0.004 ? WHITE : gap < 0 ? AHEAD : BEHIND, shown);
      }
      // ---- The speed.
      const there = shown * dials;
      if (there > 0.01) {
        const digits = String(speed);
        plate(speedX, top, 98 * size, 43 * size, INK, glass * there);
        const [large, small] = [19.5 * size, 10 * size];
        const long = wideOf(digits, large, 'heavy', true);
        const left = speedX - (long + wideOf(unit, small, 'plain') + 5 * size) / 2;
        const color = mixed(WHITE, BEHIND, Math.min(1, lost * 2));
        write(digits, left, top + 31 * size, large, color, there);
        write(unit, left + long + 5 * size, top + 31 * size, small, color, there, 'plain');
        // ---- The way down: a dot runs along it, and at its end waits the flag.
        const whole = wayLow - wayTop;
        box(wayX - 4 * size, wayTop, 8 * size, whole, INK, 0.72 * there);
        box(wayX - 1.2 * size, wayTop, 2.4 * size, whole, WHITE, 0.92 * there);
        const square = 4.6 * size;
        box(wayX - 3 * square, wayLow - square * 0.4, 6 * square, 3.4 * square, INK, there);
        for (let i = 0; i < 10; i += 2) box(wayX + ((i % 5) - 2.5) * square, wayLow + Math.floor(i / 5) * square, square, square, WHITE, there);
        if (ghost !== null) {
          disc(wayX, wayTop + whole * ghost, 6 * size, INK, 0.7 * there);
          disc(wayX, wayTop + whole * ghost, 4.6 * size, ICE, there);
        }
        disc(wayX, wayTop + whole * at, 8 * size, WHITE, there);
        disc(wayX, wayTop + whole * at, 6.2 * size, ORANGE, there);
      }
      controlsOf(controls);
      geometry.setDrawRange(0, count * 6);
      for (const one of [spot, look, tint]) one.needsUpdate = true;
    },
  };
}
