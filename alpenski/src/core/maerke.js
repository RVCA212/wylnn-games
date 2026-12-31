/** Mærket: det sted, den retning og den fart, man hopper tilbage til. Ren logik uden skærm, så den også kan prøves i Node (tests/sim/maerke.mjs). */
export const LOFT = 120, // km/t. Hurtigere kommer man ikke til at køre: lige ned ad banen når man 96, og 117 ved tyngde 15. XXL starter med 67
  TRIN = 2; // km/t pr. tryk

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
/** Farten i hele km/t, som på speedometeret. */
export const kmt = (m) => Math.round(m.fart * 3.6);
export const saetFart = (m, k) => (m.fart = clamp(k, 0, LOFT) / 3.6);
/** Et trin op (d = 1) eller ned (d = -1), altid til et lige tal: fra 37 går det til 38 eller 36. */
export const skru = (m, d) =>
  saetFart(m, (d > 0 ? Math.floor(kmt(m) / TRIN) + 1 : Math.ceil(kmt(m) / TRIN) - 1) * TRIN);

/**
 * Sneens form lige omkring et sted, i centimeter i forhold til stedet selv, hvor meget der er bygget oven på bakken dér, og hvor tæt det nærmeste rail og træ er.
 * Den gemmes med mærket. Er den anderledes, når mærket skal bruges, er banen bygget om netop dér, og så kunne man lande inde i et hop eller et rail.
 */
const RUNDT = [
  [0, 0.8],
  [0, -0.8],
  [0.8, 0],
  [-0.8, 0],
  [0, 2],
  [0, -2],
  [2, 0],
  [-2, 0],
  [1.5, 1.5],
  [-1.5, 1.5],
  [1.5, -1.5],
  [-1.5, -1.5],
];
export function aftryk(T, x, s) {
  const h = T.visible(x, -s),
    naer = (d) => Math.round(Math.min(2, ...d) * 100);
  return [
    ...RUNDT.map(([a, b]) => Math.round((T.visible(x + a, -s - b) - h) * 100)),
    Math.round((h - T.base(x, s)) * 100), // en landing kan ligge mange meter over bakken og have samme hældning
    naer(T.rails.flatMap((r) => r.pts.map((p) => Math.hypot(p.x - x, p.z + s)))),
    naer(T.obstacles.map((o) => Math.hypot(o.x - x, o.z + s))),
  ];
}
/** Et nyt mærke, hvor rytteren er nu. `sat` er den fart, han havde, så man altid kan komme tilbage til den. */
export function nyt(sim) {
  const m = sim.marker(),
    fart = Math.min(LOFT, Math.round(m.fart * 3.6)) / 3.6;
  return { ...m, fart, sat: fart, bane: sim.terrain.map.name, aftryk: aftryk(sim.terrain, m.x, m.s) };
}
/** Mærket til den bane, der køres på: samme navn, og sneen om det er, som da det blev sat. */
export const find = (L, T) =>
  L.find((m) => {
    if (m.bane !== T.map.name) return false;
    const a = aftryk(T, m.x, m.s);
    return a.length === m.aftryk.length && a.every((q, i) => Math.abs(q - m.aftryk[i]) <= 3);
  }) ?? null;
/** Lægger et nyt mærke forrest og tager det gamle på samme bane væk. Andre baners mærker bliver, til man kommer tilbage til dem. */
export function gem(L, m, gammelt) {
  const i = L.indexOf(gammelt);
  if (i >= 0) L.splice(i, 1);
  L.unshift(m);
  L.length = Math.min(L.length, 20);
}
/** Læser de gemte mærker. Et mærke med et ødelagt sted springes over, og farten klippes til. */
export function laes(L) {
  const tal = (v, a, b) => typeof v === 'number' && v >= a && v <= b;
  return (Array.isArray(L) ? L : []).slice(0, 20).flatMap((m) => {
    if (
      !m ||
      !tal(m.x, -200, 200) ||
      !tal(m.s, -100, 990) ||
      !tal(m.yaw, -181, 181) ||
      !Number.isFinite(m.fart) ||
      typeof m.bane !== 'string' ||
      !Array.isArray(m.aftryk)
    )
      return [];
    const fart = (v) => clamp(v, 0, LOFT / 3.6);
    return [
      {
        navn: 'Marker',
        bane: m.bane,
        x: m.x,
        s: m.s,
        yaw: m.yaw,
        fart: fart(m.fart),
        sat: fart(Number.isFinite(m.sat) ? m.sat : m.fart),
        aftryk: m.aftryk,
      },
    ];
  });
}
