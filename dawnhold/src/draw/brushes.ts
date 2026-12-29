/**
 * Colors, and the Skia paints made from them. Paints are created once and
 * reused for every frame.
 */
import { PaintStyle, Skia, StrokeCap, StrokeJoin, type SkPaint } from '@shopify/react-native-skia';

/** The colors of the clans, by player, in the order of CLAN_NAMES. */
export const CLAN = [
  { main: '#F2B33D', dark: '#8A4B12', light: '#FFE3A1' },
  { main: '#8E6BE8', dark: '#3A2A7A', light: '#D4C6FF' },
  { main: '#4FD0E6', dark: '#125A70', light: '#D2F7FF' },
  { main: '#E5482F', dark: '#6E1712', light: '#FFC2AE' },
] as const;

export const COLORS = {
  night: '#0B100C',
  grass: '#3F6C3B',
  grassDark: '#386334',
  grassLight: '#477641',
  sand: '#B9A671',
  water: '#2E6C8C',
  waterLight: '#4890AE',
  trunk: '#1A3322',
  leafDark: '#1F4D2D',
  leaf: '#2E6C3B',
  leafLight: '#4B8F4C',
  bark: '#5F4529',
  barkDark: '#3F2C1A',
  firDark: '#1B4636',
  fir: '#2A6349',
  firLight: '#3D8259',
  forestFloor: 'rgba(22, 48, 28, 0.4)',
  waterDeep: '#255C7A',
  bank: 'rgba(20, 40, 52, 0.55)',
  foam: 'rgba(226, 240, 236, 0.55)',
  flower: '#F3EBD8',
  flowerGold: '#F2C85B',
  tuft: '#33592F',
  bush: '#2B5A31',
  berry: '#DB4580',
  rock: '#767A88',
  rockLight: '#A7ACBA',
  oreGlint: '#E7AE3C',
  stone: '#8E8775',
  stoneDark: '#5F5A4D',
  wood: '#7A5330',
  woodDark: '#4E341D',
  woodLight: '#A67B4C',
  thatch: '#C9A85C',
  // What buildings are made of, from the first era to the last.
  log: '#8F6639',
  hide: '#B58E5E',
  plaster: '#E9DCBE',
  timber: '#4A3220',
  shingle: '#80583A',
  slate: '#5F6E84',
  ashlar: '#BDB6A6',
  cobble: '#8F8A7C',
  dirt: '#7C6547',
  door: '#5E3D22',
  glass: '#FFD98A',
  gold: '#F2C85B',
  hay: '#DDBE62',
  cloth: '#EFE5CC',
  rope: '#C8B48A',
  soil: '#5B4028',
  crop: '#8DB84A',
  fire: '#FF8A2B',
  fireLight: '#FFD36B',
  iron: '#3B3F48',
  steel: '#AEB7C4',
  skin: '#F0DDBD',
  mount: '#6B4A2E',
  mountDark: '#49311D',
  shadow: 'rgba(0, 0, 0, 0.28)',
  white: '#FFFFFF',
  good: '#6BDD7A',
  bad: '#F0554B',
  food: '#E8536F',
  woodChip: '#B98A55',
  ore: '#E7AE3C',
} as const;

export function fill(color: string): SkPaint {
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  paint.setStyle(PaintStyle.Fill);
  paint.setColor(Skia.Color(color));
  return paint;
}

export function stroke(color: string, width: number, round: boolean = true): SkPaint {
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  paint.setStyle(PaintStyle.Stroke);
  paint.setStrokeWidth(width);
  paint.setColor(Skia.Color(color));
  if (round) {
    paint.setStrokeCap(StrokeCap.Round);
    paint.setStrokeJoin(StrokeJoin.Round);
  }
  return paint;
}

/** Paints the frame drawing needs again and again. Stroke widths are in tiles. */
export interface Brushes {
  night: SkPaint;
  grass: SkPaint;
  shadow: SkPaint;
  /** Health bars. */
  barBack: SkPaint;
  barGood: SkPaint;
  barLow: SkPaint;
  barSite: SkPaint;
  /** Rings under what is selected. */
  ringOwn: SkPaint;
  ringEnemy: SkPaint;
  /** A swing of a weapon, a flying arrow, a tower's shot. */
  slash: SkPaint;
  arrow: SkPaint;
  /** A cannonball, and the fire where it leaves the cannon and where it lands. */
  ball: SkPaint;
  blast: SkPaint;
  blastCore: SkPaint;
  /** The ring where an order was given, and where something fell. */
  ping: SkPaint;
  dust: SkPaint;
  /** Where a new building would go. */
  ghostGood: SkPaint;
  ghostBad: SkPaint;
  ghostEdge: SkPaint;
  rally: SkPaint;
  rallyPole: SkPaint;
  scaffold: SkPaint;
  /** The building that is being placed is drawn through this, so that the land shows through it. */
  ghost: SkPaint;
  /** Fire and smoke on buildings. */
  flame: SkPaint;
  flameCore: SkPaint;
  glow: SkPaint;
  smoke: SkPaint;
  /** The fog image is drawn through this; so is everything else that needs a plain paint. */
  plain: SkPaint;
  /** Screen-space things: the line drawn around units, the minimap frame and the view on it. */
  trail: SkPaint;
  trailFill: SkPaint;
  mapFrame: SkPaint;
  mapBack: SkPaint;
  mapView: SkPaint;
  mapAlarm: SkPaint;
}

export function createBrushes(): Brushes {
  return {
    night: fill(COLORS.night),
    grass: fill(COLORS.grass),
    shadow: fill(COLORS.shadow),
    barBack: stroke('rgba(0, 0, 0, 0.6)', 0.14, false),
    barGood: stroke(COLORS.good, 0.09, false),
    barLow: stroke(COLORS.bad, 0.09, false),
    barSite: stroke('#F4E3A6', 0.09, false),
    ringOwn: stroke('rgba(255, 255, 255, 0.9)', 0.06),
    ringEnemy: stroke('rgba(240, 85, 75, 0.9)', 0.06),
    slash: stroke('rgba(255, 255, 255, 0.85)', 0.07),
    arrow: stroke('#F6EBC9', 0.05),
    ball: fill('#17191E'),
    blast: fill(COLORS.fire),
    blastCore: fill(COLORS.fireLight),
    ping: stroke('rgba(255, 255, 255, 0.9)', 0.06),
    dust: fill('rgba(214, 196, 160, 0.7)'),
    ghostGood: fill('rgba(107, 221, 122, 0.4)'),
    ghostBad: fill('rgba(240, 85, 75, 0.45)'),
    ghostEdge: stroke('rgba(255, 255, 255, 0.85)', 0.05),
    rally: fill('#FFFFFF'),
    rallyPole: stroke('#FFFFFF', 0.06),
    scaffold: stroke(COLORS.woodLight, 0.06),
    ghost: fill('rgba(255, 255, 255, 0.8)'),
    flame: fill(COLORS.fire),
    flameCore: fill(COLORS.fireLight),
    glow: fill('rgba(255, 170, 70, 0.16)'),
    smoke: fill('#D9D4C8'),
    plain: Skia.Paint(),
    trail: stroke('rgba(255, 255, 255, 0.9)', 2.5),
    trailFill: fill('rgba(255, 255, 255, 0.12)'),
    mapFrame: stroke('rgba(243, 235, 216, 0.85)', 1.5),
    mapBack: fill('#0B100C'),
    mapView: stroke('#FFFFFF', 1.2),
    mapAlarm: stroke(COLORS.bad, 2),
  };
}
