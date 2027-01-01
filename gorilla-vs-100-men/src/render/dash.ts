/**
 * All that is on the glass: how much life the gorilla has, how many men are left, the controls, and short words. They change with
 * every picture, so they are part of it: the phone has no text to lay out while they fight, and the knob follows the thumb without
 * delay.
 */
import * as THREE from 'three/webgpu';
import { Fn, atan, attribute, clamp, float, fract, fwidth, max, mix, smoothstep, step, texture, uniform, varying, vec2, vec4 } from 'three/tsl';
import { TAU, clamp as limit, mix as blend, smoothstep as soft } from '../math/numbers';
import type { Battle } from '../sim/battle';
import { RULES } from '../sim/rules';
import type { Hud } from '../ui/hud';
import { lay, wideOf } from '../ui/lay';
import { LETTERS, MARKS, SHEET, type Face, type Mark } from '../ui/letters';
import { BUTTONS, type ButtonName, type Pads } from '../ui/pads';
import { COLORS, fromHex } from '../ui/theme';
import { bothSides, type Formula } from './look';

/** Where the bars are, in points. */
export interface DashPlace {
  left: number;
  /** The right end of the men's side. Farther right is the button of the app. */
  right: number;
  top: number;
  width: number;
  height: number;
  /** 1 on a phone of the usual size. */
  size: number;
}

export interface Dash {
  mesh: THREE.Mesh;
  resize(width: number, height: number): void;
  /** `controls`: how far the buttons are there, from 0 to 1. `shade`: how dark it is behind what is written on the left half. */
  move(hud: Hud, battle: Battle, pads: Pads, place: DashPlace, controls: number, shade: number): void;
}

type Color = readonly [number, number, number];
const INK = fromHex(COLORS.ink);
const CREAM = fromHex(COLORS.cream);
const ORANGE = fromHex(COLORS.orange);
const AMBER = fromHex(COLORS.amber);
const RED = fromHex(COLORS.red);
const STEEL = fromHex(COLORS.steel);
const WHITE: Color = [1, 1, 1];
const DARK: Color = [0.02, 0.025, 0.015];
const MOST = 420;
/** What a piece is: full, a part of the picture of the letters, a disc or a ring, a hundred small bars, darkness at the edges, a glow. */
const KIND = { full: 0, mark: 1, disc: 2, ticks: 3, edges: 4, glow: 5 } as const;

const mixed = (a: Color, b: Color, t: number): Color => [blend(a[0], b[0], t), blend(a[1], b[1], t), blend(a[2], b[2], t)];

export function createDash(letters: THREE.Texture): Dash {
  const geometry = new THREE.BufferGeometry();
  const spot = new THREE.BufferAttribute(new Float32Array(MOST * 8), 2);
  /** Two numbers for where on the picture, or from -1 to 1 across a disc; what it is; and the size of a disc. */
  const look = new THREE.BufferAttribute(new Float32Array(MOST * 16), 4);
  const tint = new THREE.BufferAttribute(new Float32Array(MOST * 16), 4);
  /** How thick a ring is, 0 for a disc, and how much of the way round it goes. */
  const ring = new THREE.BufferAttribute(new Float32Array(MOST * 8), 2);
  const lists = [spot, look, tint, ring];
  for (const one of lists) one.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MOST * 12), 3));
  geometry.setAttribute('spot', spot);
  geometry.setAttribute('look', look);
  geometry.setAttribute('tint', tint);
  geometry.setAttribute('ring', ring);
  geometry.setIndex(Array.from({ length: MOST }, (_, i) => [0, 1, 2, 2, 1, 3].map((k) => i * 4 + k)).flat());

  const screen = uniform(new THREE.Vector2(844, 390));
  const material = new THREE.MeshBasicNodeMaterial();
  material.vertexNode = Fn(() => {
    const at: Formula = (attribute('spot', 'vec2') as Formula).div(screen).mul(2).sub(1);
    return vec4(at.x, at.y.negate(), 0, 1);
  })();
  material.fragmentNode = Fn(() => {
    const seen: Formula = varying(attribute('look', 'vec4'));
    const color: Formula = varying(attribute('tint', 'vec4'));
    const round: Formula = varying(attribute('ring', 'vec2'));
    const kind = seen.z;
    const is = (which: number): Formula => step(which - 0.5, kind).mul(step(kind, which + 0.5));
    const piece: Formula = texture(letters, clamp(seen.xy, 0, 1));
    // Points from the edge of the disc inward.
    const far = vec2(seen.xy).length();
    const deep = float(1).sub(far).mul(seen.w);
    const thick = round.x;
    const part = fract(atan(seen.x, seen.y.negate()).div(TAU));
    const turned = clamp(round.y.sub(part).mul(seen.w).mul(3).add(0.5), 0, 1).max(step(0.999, round.y));
    const disc = clamp(deep.add(0.5), 0, 1).sub(clamp(deep.sub(thick).add(0.5), 0, 1).mul(step(0.01, thick))).mul(turned);
    const across = fract(seen.x);
    const fine = max(fwidth(seen.x), 0.001);
    const ticks = mix(smoothstep(0, fine, across).mul(smoothstep(0.64, float(0.64).sub(fine), across)), float(0.64), smoothstep(0.35, 0.7, fine));
    const edges = smoothstep(0.62, 1.38, far);
    const glow = max(float(1).sub(far), 0);
    const cover = is(KIND.full).add(piece.a.mul(is(KIND.mark))).add(disc.mul(is(KIND.disc))).add(ticks.mul(is(KIND.ticks))).add(edges.mul(is(KIND.edges))).add(glow.mul(glow).mul(is(KIND.glow)));
    return vec4(color.rgb.mul(mix(vec4(1).rgb, piece.rgb, is(KIND.mark))), color.a.mul(cover));
  })();
  material.transparent = true;
  material.depthTest = false;
  material.depthWrite = false;
  bothSides(material);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 30;

  let count = 0;
  const [spots, looks, tints, rings] = [spot.array as Float32Array, look.array as Float32Array, tint.array as Float32Array, ring.array as Float32Array];
  /** One corner: k is 0 for upper left, 1 upper right, 2 lower left, 3 lower right. */
  const corner = (k: number, x: number, y: number, u: number, v: number, kind: number, radius: number, color: Color, alpha: number, thick: number, part: number): void => {
    const at = count * 4 + k;
    spots[at * 2] = x;
    spots[at * 2 + 1] = y;
    looks[at * 4] = u;
    looks[at * 4 + 1] = v;
    looks[at * 4 + 2] = kind;
    looks[at * 4 + 3] = radius;
    tints[at * 4] = color[0];
    tints[at * 4 + 1] = color[1];
    tints[at * 4 + 2] = color[2];
    tints[at * 4 + 3] = alpha;
    rings[at * 2] = thick;
    rings[at * 2 + 1] = part;
  };
  const room = (): boolean => count < MOST;
  /** A plate whose upper edge is `lean` points farther right than its lower one. */
  const plate = (left: number, top: number, wide: number, high: number, lean: number, upper: Color, lower: Color, alpha: number): void => {
    if (!room() || wide <= 0) return;
    corner(0, left + lean, top, 0, 0, KIND.full, 0, upper, alpha, 0, 1);
    corner(1, left + wide + lean, top, 0, 0, KIND.full, 0, upper, alpha, 0, 1);
    corner(2, left, top + high, 0, 0, KIND.full, 0, lower, alpha, 0, 1);
    corner(3, left + wide, top + high, 0, 0, KIND.full, 0, lower, alpha, 0, 1);
    count += 1;
  };
  /** Small bars from number `from` to number `to`, of a hundred. */
  const ticks = (left: number, top: number, each: number, high: number, lean: number, from: number, to: number, upper: Color, lower: Color, alpha: number): void => {
    if (!room() || to <= from) return;
    const [a, b] = [left + from * each, left + to * each];
    corner(0, a + lean, top, from, 0, KIND.ticks, 0, upper, alpha, 0, 1);
    corner(1, b + lean, top, to, 0, KIND.ticks, 0, upper, alpha, 0, 1);
    corner(2, a, top + high, from, 1, KIND.ticks, 0, lower, alpha, 0, 1);
    corner(3, b, top + high, to, 1, KIND.ticks, 0, lower, alpha, 0, 1);
    count += 1;
  };
  /** A disc, or with `thick` only a ring that is so many points wide. `part`: how much of the way round, clockwise from above. */
  const disc = (x: number, y: number, radius: number, color: Color, alpha: number, thick = 0, part = 1, kind: number = KIND.disc): void => {
    if (!room() || alpha <= 0.004) return;
    const far = radius + 1;
    const edge = far / radius;
    for (let k = 0; k < 4; k += 1) {
      const [sx, sy] = [k % 2 ? 1 : -1, k > 1 ? 1 : -1];
      corner(k, x + sx * far, y + sy * far, sx * edge, sy * edge, kind, radius, color, alpha, thick, part);
    }
    count += 1;
  };
  /** A piece of the picture of the letters. */
  const piece = (x: number, y: number, wide: number, high: number, [px, py, pw, ph]: readonly number[], lean: number, upper: Color, lower: Color, alpha: number): void => {
    if (!room() || alpha <= 0.004) return;
    const [u0, v0, u1, v1] = [px! / SHEET.wide, py! / SHEET.high, (px! + pw!) / SHEET.wide, (py! + ph!) / SHEET.high];
    corner(0, x + lean, y, u0, v0, KIND.mark, 0, upper, alpha, 0, 1);
    corner(1, x + wide + lean, y, u1, v0, KIND.mark, 0, upper, alpha, 0, 1);
    corner(2, x, y + high, u0, v1, KIND.mark, 0, lower, alpha, 0, 1);
    corner(3, x + wide, y + high, u1, v1, KIND.mark, 0, lower, alpha, 0, 1);
    count += 1;
  };
  const sign = (name: Mark, x: number, y: number, size: number, color: Color, alpha: number): void => piece(x - size / 2, y - size / 2, size, size, MARKS[name], 0, color, color, alpha);
  /** Words whose capitals are `size` points high. `x` is their left end, `y` is their foot. */
  const write = (words: string, x: number, y: number, size: number, upper: Color, lower: Color, alpha: number, face: Face = 'plain', lean = 0): void => {
    const { cap, over, line } = LETTERS[face];
    const k = size / cap;
    lay(words, face, face === 'heavy', ([px, py, cell, before], at) => {
      const top = y - (cap + over) * k;
      // The foot of a letter stays where it is when it leans.
      const shift = lean * (line - over - cap) * k;
      piece(x + (at - before) * k - shift, top, cell * k, line * k, [px, py, cell, line], lean * line * k, upper, lower, alpha);
    });
  };
  /** The same with a shade under it, to be read on leaves and mud alike. */
  const clear = (words: string, x: number, y: number, size: number, upper: Color, lower: Color, alpha: number, face: Face = 'plain', lean = 0): void => {
    const off = Math.max(1, size * 0.075);
    write(words, x + off * 0.7, y + off, size, DARK, DARK, alpha * 0.75, face, lean);
    write(words, x, y, size, upper, lower, alpha, face, lean);
  };
  const middle = (words: string, x: number, y: number, size: number, upper: Color, lower: Color, alpha: number, face: Face = 'plain', lean = 0): void => clear(words, x - wideOf(words, size, face, face === 'heavy') / 2, y, size, upper, lower, alpha, face, lean);

  // ---- The bars
  const bars = (hud: Hud, battle: Battle, place: DashPlace): void => {
    const { left, right, top, size } = place;
    const there = hud.shown;
    const low = soft(0.34, 0.2, hud.health);
    const beat = 0.5 + 0.5 * Math.sin(hud.time * 9);
    const lean = 5 * size;
    const numbers = wideOf('100', 30 * size, 'heavy', true);
    const from = left + 60 * size;
    const to = right - numbers - 11 * size;
    const wide = Math.min(300 * size, (to - from - 22 * size) / 2);
    const high = 13 * size;
    const y = top + 23 * size;
    // His face in a slanted frame.
    const [fw, fh, fl] = [47 * size, 44 * size, 9 * size];
    const frame = battle.gorilla.rage > 0 ? mixed(ORANGE, RED, beat) : mixed(CREAM, RED, low * beat);
    plate(left - 2 * size, top - 2 * size, fw + 4 * size, fh + 4 * size, fl, frame, frame, 0.95 * there);
    plate(left, top, fw, fh, fl, INK, INK, there);
    const face = mixed(mixed(WHITE, [1, 0.42, 0.34], low * (0.4 + 0.6 * beat)), [1, 0.55, 0.4], limit(hud.hurt) * 0.5);
    // The picture of his face leans with its frame.
    piece(left, top, fw, fh, MARKS.face, fl, face, face, there);
    clear('GORILLA', from + 4 * size, top + 15.5 * size, 11.5 * size, CREAM, CREAM, there);
    // It is full at the middle of the screen and gets shorter towards it, like that of the men on the other side.
    plate(from - 1.5 * size, y - 1.5 * size, wide + 3 * size, high + 3 * size, lean, DARK, DARK, 0.66 * there);
    const full = wide * limit(hud.health);
    const late = wide * limit(hud.late);
    plate(from + wide - late, y, late - full, high, lean, WHITE, CREAM, 0.95 * there);
    plate(from + wide - full, y, full, high, lean, mixed(AMBER, [1, 0.5, 0.36], low), mixed(ORANGE, RED, low), there);
    plate(from + wide - full, y, full, high * 0.28, lean, WHITE, WHITE, 0.24 * there);
    for (let i = 1; i < 4; i += 1) plate(from + (wide * i) / 4 - 0.8 * size, y, 1.6 * size, high, lean, DARK, DARK, 0.62 * there);

    // The men: one small bar for each of them.
    const each = wide / 100;
    const begin = to - wide;
    plate(begin - 1.5 * size, y - 1.5 * size, wide + 3 * size, high + 3 * size, lean, DARK, DARK, 0.66 * there);
    ticks(begin, y, each, high, lean, 0, hud.men, [0.95, 0.98, 1], STEEL, there);
    ticks(begin, y, each, high, lean, hud.men, hud.menLate, ORANGE, RED, there);
    clear('MEN LEFT', to - wideOf('MEN LEFT', 11.5 * size, 'plain') + 2 * size, top + 15.5 * size, 11.5 * size, CREAM, CREAM, there);
    const big = 30 * size * (1 + 0.16 * hud.flash * hud.flash);
    const number = String(hud.men);
    const hot = Math.min(1, hud.flash * 1.6);
    clear(number, right - wideOf(number, big, 'heavy', true), y + high, big, mixed(CREAM, AMBER, hot), mixed(CREAM, ORANGE, hot), there, 'heavy');
    if (hud.row > 1 && hud.rowFor > 0) {
      const words = `-${hud.row}`;
      const grown = 19 * size * (1 + 0.5 * soft(1.18, 1.3, hud.rowFor)) * (1 + Math.min(0.5, hud.row * 0.03));
      clear(words, right - wideOf(words, grown, 'heavy', true), y + high + 9 * size + grown, grown, AMBER, ORANGE, there * soft(0, 0.35, hud.rowFor), 'heavy');
    }
  };

  // ---- The controls. How far each button is lit, and how far down it is, changes softly.
  const lit: Record<ButtonName, number> = { swipe: 0, slam: 0, grab: 0, charge: 0, roar: 0 };
  const rested: Record<ButtonName, number> = { swipe: 1, slam: 1, grab: 1, charge: 1, roar: 0 };
  const controls = (hud: Hud, battle: Battle, pads: Pads, shown: number): void => {
    if (shown < 0.01) return;
    const { gorilla } = battle;
    const u = pads.unit;
    // The stick is faint until a thumb holds it.
    const holds = pads.stick === null ? 0 : 1;
    disc(pads.baseX, pads.baseY, pads.reach + 13 * u, DARK, (0.2 + 0.1 * holds) * shown);
    disc(pads.baseX, pads.baseY, pads.reach + 13 * u, WHITE, (0.3 + 0.22 * holds) * shown, 1.6);
    disc(pads.baseX + pads.knobX, pads.baseY + pads.knobY, 24 * u, CREAM, (0.34 + 0.4 * holds) * shown);
    disc(pads.baseX + pads.knobX, pads.baseY + pads.knobY, 24 * u, WHITE, 0.5 * shown, 1.6);
    for (const name of BUTTONS) {
      const { x, y, r, finger } = pads.buttons[name];
      const down = (lit[name] += ((finger === null ? 0 : 1) - lit[name]) * 0.5);
      const carries = name === 'grab' && gorilla.held >= 0;
      const ready = name === 'slam' ? 1 - gorilla.slamRest / RULES.slam.rest : name === 'charge' ? 1 - gorilla.chargeRest / RULES.charge.rest : name === 'roar' ? (gorilla.rage > 0 ? gorilla.rage / RULES.roar.seconds : gorilla.anger) : 1;
      const full = name === 'roar' ? (gorilla.anger >= 1 ? 1 : 0) : ready >= 1 ? 1 : 0;
      // It lights up for a moment when it can be used again.
      const rest = (rested[name] = full ? Math.min(1, rested[name] + 0.05) : 0);
      const fresh = full ? 1 - rest : 0;
      const wanted = hud.hint?.button === name || (name === 'roar' && full) ? 0.5 + 0.5 * Math.sin(hud.time * 7) : 0;
      const size = r * (1 - 0.07 * down + 0.05 * wanted);
      const hot = name === 'roar' ? (gorilla.rage > 0 ? 0.35 : full) : carries ? 0.8 : 0;
      if (wanted > 0 || fresh > 0.02) disc(x, y, size * 1.62, ORANGE, Math.max(wanted * 0.75, fresh * 0.8) * shown, 0, 1, KIND.glow);
      disc(x, y, size, mixed(mixed(INK, ORANGE, hot), CREAM, down * 0.75), blend(blend(0.5, 0.9, hot), 0.9, down) * shown);
      disc(x, y, size, WHITE, (full ? 0.62 : 0.24) * shown, 1.7);
      if (!full && ready > 0.01) disc(x, y, size, gorilla.rage > 0 && name === 'roar' ? RED : ORANGE, shown, 3.2, limit(ready));
      const dim = full || name === 'swipe' || name === 'grab' ? 1 : 0.42;
      const ink = mixed(CREAM, INK, Math.max(down, 0));
      sign(name === 'grab' && carries ? 'throw' : name, x, y - size * (name === 'swipe' ? 0.13 : 0.16), size * (name === 'swipe' ? 1.12 : 1.06), ink, dim * shown);
      const words = name === 'grab' && carries ? 'THROW' : name.toUpperCase();
      const cap = (name === 'swipe' ? 8.6 : 7.4) * u;
      write(words, x - wideOf(words, cap, 'plain') / 2, y + size * 0.66, cap, ink, ink, dim * shown);
    }
  };

  /** What to do under the heap: tap, and how far he is. */
  const prompt = (hud: Hud, { width, height, size }: DashPlace): void => {
    const there = hud.prompt;
    if (there < 0.01) return;
    const beat = 0.5 + 0.5 * Math.sin(hud.time * 15);
    const cap = 34 * size * (1 + 0.07 * beat + 0.1 * hud.hit);
    const x = width / 2;
    const y = height * 0.86;
    middle('TAP! TAP! TAP!', x, y - 15 * size, cap, mixed(CREAM, AMBER, beat), mixed(AMBER, ORANGE, beat), there, 'heavy', 0.14);
    const wide = Math.min(300 * size, width * 0.5);
    const high = 11 * size;
    plate(x - wide / 2 - 2 * size, y - 2 * size, wide + 4 * size, high + 4 * size, 4 * size, DARK, DARK, 0.72 * there);
    plate(x - wide / 2, y, wide * hud.free, high, 4 * size, mixed(AMBER, WHITE, hud.hit), mixed(ORANGE, AMBER, hud.hit), there);
  };

  const words = (hud: Hud, { width, height, size, top }: DashPlace): void => {
    const { banner, hint } = hud;
    if (banner) {
      const come = soft(0, 0.13, banner.time);
      const go = soft(banner.long, banner.long - 0.25, banner.time);
      const end = banner.where === 'end';
      const cap = (end ? 64 : 46) * size * (1.7 - 0.7 * come + (end ? 0.01 : 0.04) * banner.time);
      const [upper, lower] = banner.tone === 'red' ? [ORANGE, RED] : banner.tone === 'orange' ? [end ? CREAM : AMBER, ORANGE] : [CREAM, AMBER];
      const y = height * (end ? 0.86 : banner.where === 'low' ? 0.84 : 0.42);
      middle(banner.text, width / 2, y, cap, upper, lower, come * go, 'heavy', end ? 0 : 0.14);
      if (end) {
        // The lines grow out of the middle.
        const wide = wideOf(banner.text, 64 * size, 'heavy', true) * 1.08 * soft(0.1, 0.7, banner.time);
        for (const line of [y - cap - 15 * size, y + 12 * size]) plate(width / 2 - wide / 2, line, wide, 2.2 * size, 0, AMBER, ORANGE, 0.9 * go);
      }
    }
    if (hint) {
      const there = soft(0, 0.3, hint.time) * hud.shown;
      const cap = 11.5 * size;
      const wide = wideOf(hint.text, cap, 'plain');
      const y = top + 62 * size;
      plate(width / 2 - wide / 2 - 14 * size, y, wide + 28 * size, 27 * size, 6 * size, INK, INK, 0.72 * there);
      write(hint.text, width / 2 - wide / 2 + 2 * size, y + 19 * size, cap, CREAM, CREAM, there);
    }
  };

  return {
    mesh,
    resize(width, height) {
      screen.value.set(width, height);
    },
    move(hud, battle, pads, place, buttons, shade) {
      count = 0;
      const { width, height } = place;
      const danger = battle.stage === 'fight' ? soft(0.3, 0.08, hud.health) * (0.36 + 0.14 * Math.sin(hud.time * 5)) : 0;
      const red = Math.max(danger, hud.hurt * 0.34);
      if (red > 0.01 || hud.prompt > 0.01) {
        const dark = mixed([0.62, 0.03, 0.01], DARK, hud.prompt * (1 - hud.hit * 0.5));
        for (let k = 0; k < 4; k += 1) corner(k, k % 2 ? width : 0, k > 1 ? height : 0, k % 2 ? 1 : -1, k > 1 ? 1 : -1, KIND.edges, 0, dark, Math.max(red, hud.prompt * 0.75), 0, 1);
        count += 1;
      }
      if (shade > 0.01) {
        const steps = [[0, 0.8], [0.34, 0.56], [0.74, 0]] as const;
        for (let n = 1; n < steps.length; n += 1) {
          for (let k = 0; k < 4; k += 1) {
            const [across, much] = steps[n - 1 + (k % 2)]!;
            corner(k, across * width, k > 1 ? height : 0, 0, 0, KIND.full, 0, DARK, much * shade, 0, 1);
          }
          count += 1;
        }
      }
      if (hud.shown > 0.01) bars(hud, battle, place);
      controls(hud, battle, pads, buttons * hud.shown * (1 - hud.prompt));
      prompt(hud, place);
      words(hud, place);
      mesh.visible = count > 0;
      geometry.setDrawRange(0, count * 6);
      for (const one of lists) {
        one.clearUpdateRanges();
        one.addUpdateRange(0, count * 4 * one.itemSize);
        one.needsUpdate = true;
      }
    },
  };
}
