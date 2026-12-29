import { afstand, bygBord, bygKuppel, bygLaebe, hoejest, laeg, laegLaeber, SKRAENT, sted } from './former.js';
import { DEG, clamp, fbm, lerp, makeNoise, smax, smooth } from './math.js';

/** Mål for hop. Vinkler i grader, længder i meter. gap = bordets længde fra kant til knæk. */
export const KICKERS = {
  S: {
    navn: 'Small',
    angle: 15,
    radius: 13,
    straight: 1.0,
    width: 4.5,
    gap: 4.5,
    drop: 0.25,
    deck: 6,
    land: 24,
    landLen: 12,
    landWidth: 9,
  },
  M: {
    navn: 'Medium',
    angle: 20,
    radius: 18,
    straight: 2.0,
    width: 5.5,
    gap: 9,
    drop: 0.4,
    deck: 6,
    land: 29,
    landLen: 20,
    landWidth: 14,
  },
  L: {
    navn: 'Large',
    angle: 26,
    radius: 27,
    straight: 2.6,
    width: 7,
    gap: 16,
    drop: 0.7,
    deck: 7,
    land: 33,
    landLen: 32,
    landWidth: 18,
  },
  XXL: {
    navn: 'XXL',
    angle: 31,
    radius: 40,
    straight: 3.6,
    width: 9.5,
    gap: 25,
    drop: 1.0,
    deck: 8,
    land: 37,
    landLen: 55,
    landWidth: 24,
  },
};

export const RAIL_SHAPES = {
  flat: 'Straight',
  down: 'Down',
  kink: 'Kink',
  dfd: 'Down-flat-down',
  rainbow: 'Rainbow',
  curve: 'Curve',
  long: 'Long tube',
};

export const DEFAULT_MAP = {
  format: 'skispil-bane',
  version: 1,
  name: 'Crab Park',
  seed: 11,
  pisteHalf: 44,
  powder: 0.42,
  // [meter ned ad bakken, hældning i grader]
  profile: [
    [0, 8],
    [6, 11],
    [17, 25],
    [38, 20],
    [48, 11],
    [62, 11],
    [70, 25],
    [88, 18],
    [118, 17],
    [130, 10],
    [160, 10],
    [172, 26],
    [198, 21],
    [212, 29],
    [248, 27],
    [264, 10],
    [314, 9],
    [330, 28],
    [374, 22],
    [416, 11],
    [460, 3],
    [505, 0],
  ],
  spawns: [
    { navn: 'Top', x: 12, s: 5 },
    { navn: 'Medium', x: 12, s: 10, v: 3 },
    { navn: 'Large', x: 12, s: 78, v: 13.5 },
    { navn: 'XXL', x: 12, s: 192, v: 18.5 },
    { navn: 'Rails', x: -16, s: 16 },
    { navn: 'Carving', x: -33, s: 8, v: 3 },
    { navn: 'Powder', x: -60, s: 64, v: 8 },
  ],
  objects: [
    { type: 'kicker', size: 'M', x: 12, s: 46, yaw: 0 },
    { type: 'kicker', size: 'L', x: 12, s: 132, yaw: 0 },
    { type: 'kicker', size: 'XXL', x: 12, s: 268, yaw: 0 },
    { type: 'rail', shape: 'flat', profile: 'box', w: 0.42, len: 7, h: 0.42, x: -8, s: 44, yaw: 0, ramp: true },
    { type: 'rail', shape: 'flat', profile: 'tube', w: 0.11, len: 8, h: 0.5, x: -16, s: 44, yaw: 0, ramp: true },
    {
      type: 'rail',
      shape: 'down',
      profile: 'tube',
      w: 0.12,
      len: 11,
      h: 1.0,
      h2: 0.55,
      x: -8,
      s: 88,
      yaw: 0,
      ramp: true,
    },
    {
      type: 'rail',
      shape: 'rainbow',
      profile: 'box',
      w: 0.34,
      len: 9,
      h: 0.45,
      arc: 0.55,
      x: -17,
      s: 90,
      yaw: 0,
      ramp: true,
    },
    {
      type: 'rail',
      shape: 'kink',
      profile: 'tube',
      w: 0.12,
      len: 14,
      h: 1.0,
      h2: 0.6,
      x: -8,
      s: 136,
      yaw: 0,
      ramp: true,
    },
    {
      type: 'rail',
      shape: 'curve',
      profile: 'box',
      w: 0.38,
      len: 11,
      h: 0.5,
      bend: 38,
      x: -24,
      s: 138,
      yaw: 0,
      ramp: true,
    }, // til side for den linje, man ruller ad fra «Rails»: i 16 m/s er kurven for skarp til at tage uden at styre
    {
      type: 'rail',
      shape: 'down',
      profile: 'tube',
      w: 0.12,
      len: 18,
      h: 1.2,
      h2: 0.7,
      x: -11,
      s: 200,
      yaw: 0,
      ramp: true,
    },
    { type: 'kicker', size: 'S', x: 28, s: 34, yaw: 0 }, // øverst til højre, hvor farten passer til den. Nede ved s 240 kom man med 90 km/t og ramte siden af den
  ],
};

/** Fra 0 til 1 med blød start og slutning og jævn fart imellem. Største hældning 1,25 mod 1,5 i smooth(). */
const jaevnt = (t) => (t < 0.2 ? (t * t) / 0.32 : t > 0.8 ? 1 - ((1 - t) * (1 - t)) / 0.32 : (t - 0.1) / 0.8);
const DU = 0.05,
  S0 = -120,
  S1 = 1000;

export class Terrain {
  constructor(map = DEFAULT_MAP) {
    this.load(map);
  }

  load(map) {
    this.map = map;
    this.noise = makeNoise(map.seed ?? 11);
    this.half = map.pisteHalf ?? 30;
    this.powderMax = map.powder ?? 0.42;
    this.len = map.len ?? 540; // så lang er banen, før den flader helt ud
    this.#buildProfile(map.profile);
    this.kickers = [];
    this.rails = [];
    this.#former(map);
    for (const o of map.objects) {
      if (o.type === 'kicker') this.kickers.push(this.#buildKicker(o));
      else if (o.type === 'rail') this.rails.push(this.#buildRail(o));
    }
    this.ramps = [...this.kickers.filter((k) => !k.type), ...this.rails.map((r) => r.rampK).filter(Boolean)];
    this.#plant(map.seed ?? 11);
  }

  /** Den skulpterede sne: først borde og kupler, så de afsæt, der står op ad dem. Til sidst knækkene, som man også kan springe fra. */
  #former(map) {
    const O = map.objects,
      bakke = (x, s) => this.base(x, s);
    this.#spande([], []);
    const F = O.flatMap((o) =>
      o.type === 'bord' ? [bygBord(o, bakke)] : o.type === 'kuppel' ? [bygKuppel(o, bakke)] : [],
    );
    this.#spande(F, []);
    const L = O.filter((o) => o.type === 'laebe').map((o) =>
      bygLaebe(
        o,
        bakke,
        (x, s) => this.bund(x, s),
        (x, s) => (this.bund(x, s), this.gr),
      ),
    );
    for (const k of L) {
      // afsættet hører til det bord, det står op ad, og skærer kun i det
      this.bund(k.o.x + k.n * 0.4, k.o.s + k.c * 0.4);
      k.gr = this.gr;
      // det bord, der ligger bag kanten, bestemmer, hvor langt der er til knækket
      const [bx, bs] = [k.o.x + k.n * 1.5, k.o.s + k.c * 1.5],
        b = F.filter((q) => q.type === 'bord')
          .map((q) => [q, sted(q, q.kn, q.midt)])
          .filter(([q, p]) => Math.hypot(p[0] - bx, p[1] - bs) < q.top + q.halfL + 4)
          .sort((q, r) => Math.hypot(q[1][0] - bx, q[1][1] - bs) - Math.hypot(r[1][0] - bx, r[1][1] - bs))[0],
        gap = b ? Math.max(2, (b[1][0] - k.o.x) * k.n + (b[1][1] - k.o.s) * k.c) : 12;
      Object.assign(k, {
        kind: 'kicker',
        P: {
          navn: k.o.navn ?? 'Jump',
          angle: k.o.vinkel ?? 26,
          gap,
          landLen: b?.[0].landLen ?? 30,
          width: k.o.w,
          straight: k.o.lige ?? 2.4,
        },
        halfW: k.b0,
        halfL: b?.[0].halfL ?? k.b0,
        sideR: k.vl,
        lip: { x: k.o.x, z: -k.o.s, y: k.lipY },
        knuckle: k.L + gap,
        end: k.L + gap + (b?.[0].landLen ?? 30),
        reach: k.b0 + k.ud,
      });
      this.kickers.push(k);
    }
    this.#spande(F, L);
    this.laeber = L;
    // hvor bred er skrænten op til bordet på hver side af banen? 0 = der er ikke noget bord at køre på dér
    for (const k of L) {
      const bred = (d) => {
        let b = 0;
        for (let u = 4; u < k.L; u += 2)
          for (let e = 0.4; e < 9; e += 0.4) {
            const [x, s] = sted(k, u, d * (k.halfW + e));
            if (this.nabobane(k, x, s) !== null) break;
            if (this.ground(x, s) < this.bund(x, s) - 0.05) b = Math.max(b, e);
          }
        return b;
      };
      const bord = (b) => (b < 2.5 ? 0 : b); // en smal kant uden på det yderste hop er ikke noget, man kan køre på
      k.skV = bord(bred(-1));
      k.skH = bord(bred(1));
      // er der en anden bane lige ved siden af? Yderst er der kun sidesporet
      const nabo = (d) =>
        L.some((q) => q !== k && q.gr === k.gr && Math.abs((q.o.x - k.o.x) * d - k.halfW - q.halfW) < 1.5);
      k.naboV = nabo(-1);
      k.naboH = nabo(1);
    }
    // knæk, man kan springe fra: kanten af hvert bord, og dem, bakken selv har
    this.knaek = [];
    const LANG = 16,
      knaek = (x, s, yaw, halfW, landLen, navn, o) => {
        const c = Math.cos(yaw),
          n = Math.sin(yaw);
        this.knaek.push({
          o,
          kind: 'kicker',
          huck: true,
          x0: x - n * LANG,
          s0: s - c * LANG,
          c,
          n,
          yaw,
          L: LANG,
          halfW,
          halfL: halfW,
          lipRel: 0,
          P: { navn: navn ?? 'Knuckle', gap: 0, landLen, angle: 0 },
          lip: { x, z: -s, y: this.ground(x, s) },
          knuckle: LANG,
          end: LANG + landLen,
        });
      };
    for (const f of F)
      if (f.type === 'bord' && f.o.huck !== false) {
        const u = f.kn - (f.o.knaek ?? 3.2) / 2 + 0.3,
          [x, s] = sted(f, u, f.midt);
        knaek(x, s, f.R ? f.yaw + u / f.R : f.yaw, f.halfL, f.landLen, f.o.navn, f.o);
      }
    for (const o of O)
      if (o.type === 'knaek') knaek(o.x, o.s, (o.yaw || 0) * DEG, (o.w ?? 20) / 2, o.landLen ?? 25, o.navn, o);
  }

  /** Hver form ligger i de 16 m lange felter, den når ind over, så et opslag kun ser på dem i nærheden. Borde med samme `gr` hører sammen. */
  #spande(F, L) {
    this.former = [...F, ...L];
    this.spande = null;
    if (!F.length && !L.length) return;
    const G = new Map(),
      n = Math.ceil((S1 - S0) / 16) + 1,
      i16 = (f, i) => f.smax >= S0 + i * 16 && f.smin <= S0 + i * 16 + 16;
    F.forEach((f, i) => {
      const k = (f.gr = f.o.gr ?? i);
      G.has(k) ? G.get(k).push(f) : G.set(k, [f]);
    });
    this.spande = Array.from({ length: n }, (_, i) => ({
      borde: [...G.values()].map((g) => g.filter((f) => i16(f, i))).filter((g) => g.length),
      laeber: L.filter((f) => i16(f, i)),
    }));
  }
  #spand(s) {
    return this.spande[clamp(Math.floor((s - S0) / 16), 0, this.spande.length - 1)];
  }

  /** Det knæk, man er på vej ud over, hvis man står i (x, s) */
  knaekVed(x, s) {
    let best = null,
      d = 1e9;
    for (const k of this.knaek) {
      const u = (x - k.x0) * k.n + (s - k.s0) * k.c;
      if (u < 0 || u > k.L || Math.abs((x - k.x0) * k.c - (s - k.s0) * k.n) > k.halfW) continue;
      if (k.L - u < d) {
        d = k.L - u;
        best = k;
      }
    }
    return best;
  }

  /** Bakken med borde og kupler, men uden afsæt. */
  bund(x, s) {
    let h = this.base(x, s);
    this.gr = null; // det bord, man står på
    if (this.spande) {
      const L = this.#spand(s).borde;
      for (let i = 0; i < L.length; i++) {
        const y = hoejest(L[i], x, s, h),
          f = L[i].bedst;
        if (!f) continue;
        h = laeg(f, h, y);
        if (f._a > 0.5) this.gr = f.gr;
      }
    }
    return h;
  }
  /** Formens egen flade oven på bakken, uden dens naboer. Naboerne tegner sig selv, så hjørnet imellem dem bliver en ren linje. */
  egen(F, x, s) {
    const h = this.base(x, s),
      y = hoejest((F.solo ??= [F]), x, s, h);
    return y > h - 4 ? laeg(F, h, y) : h;
  }
  /** Højden af et andet afsæts bane i (x, s), eller null. */
  nabobane(k, x, s) {
    let y = null;
    for (const F of this.#spand(s).laeber) {
      const e = F === k ? null : afstand(F, x, s);
      if (e && e.e <= 0.02) y = Math.max(y ?? -1e9, e.y);
    }
    return y;
  }
  /** Er (x, s) inde i et afsæts bane eller i skrænten ned til den? Så er bordet skåret væk her, og svaret er banens højde. Ellers null. */
  udskaering(gr, x, s, h, kant = 0) {
    let y = null;
    for (const F of this.#spand(s).laeber) {
      const e = F.gr === gr ? afstand(F, x, s) : null;
      if (e && (e.e <= kant || (h > e.y && e.e < SKRAENT + kant - 0.5))) y = Math.min(y ?? 1e9, e.y);
    }
    return y;
  }
  /** Bakken med de skulpterede former, men uden de gamle hop og railenes snerampe. */
  ground(x, s) {
    const h = this.bund(x, s);
    if (!this.spande) return h;
    const L = this.#spand(s).laeber;
    if (!L.length) return h;
    _g.h = h;
    _g.gx = _g.gs = 0;
    _g.gr = this.gr;
    laegLaeber(L, x, s, _g);
    return _g.h;
  }

  /** Skoven langs pisten og masterne. Ligger her, fordi man kan køre ind i dem. */
  #plant(seed) {
    let a = seed * 31 + 7;
    const rng = () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      },
      n = makeNoise(seed + 5),
      T = (this.trees = []);
    this.obstacles = [];
    const skov = this.map.skov ?? 1, // 1 = tæt skov, 0,2 = højt oppe på fjeldet
      fri = this.map.skov === undefined ? 0 : 7;
    for (let i = 0; i < 9000 && T.length < 1500 * skov; i++) {
      const side = rng() < 0.5 ? -1 : 1,
        x = side * (this.half + 9 + rng() ** 1.5 * 112),
        s = -50 + rng() * (this.len + 100),
        d = Math.abs(x) - this.half,
        den = n(x * 0.022, s * 0.022) * 0.6 + n(x * 0.07 + 9, s * 0.07) * 0.35 + 0.1 + smooth(10, 60, d) * 0.55,
        keep = rng(),
        kind = Math.floor(rng() * 3),
        h = 5 + rng() * 6 + (d > 40 ? 3 : 0),
        rot = rng() * 6.28;
      if (den < keep * 0.75 + 0.05) continue;
      if (d < 9 + fri || (!fri && x < 0 && d < 31 && s < 215 && s > 20)) continue; // bred, åben pudderlinje
      T.push({ x, s, h, kind, rot, near: d < 34 });
      if (d < 60) this.obstacles.push({ x, z: -s, r: 0.09 + h * 0.012, h: 3.4, navn: 'træ' });
    }
    this.masts = [];
    for (let s = 20; s < this.len - (this.map.len ? 50 : 100); s += 60)
      for (const d of [-1, 1]) this.masts.push({ x: d * (this.half + 3), s, d }); // uden for kanten: kommer man ind fra puddersneen uden at styre, følger man kanten 1-2 m inde på pisten
    for (const m of this.masts) this.obstacles.push({ x: m.x, z: -m.s, r: 0.12, h: 6, navn: 'mast' });
    for (let s = -20; s < this.len; s += 62)
      this.obstacles.push({ x: this.half + 21, z: -s, r: 0.26, h: 6, navn: 'mast' });
    for (const o of this.map.objects)
      if (o.type === 'mast') this.obstacles.push({ x: o.x, z: -o.s, r: 0.3, h: 12, navn: 'mast', inde: true });
    for (const o of this.obstacles) o.y = o.inde ? this.ground(o.x, -o.z) : this.base(o.x, -o.z);
    this.inde = this.obstacles.some((o) => o.inde); // står der noget midt på pisten, man kan ramme?
  }

  #buildProfile(pts) {
    const n = S1 - S0 + 1,
      jaevn = !!this.map.glat; // den nye park: jævn krumning i dalene, så trykket ikke topper på midten
    this.ph = new Float64Array(n);
    this.pm = new Float64Array(n);
    const ang = (s) => {
      if (s <= pts[0][0]) return pts[0][1];
      for (let i = 1; i < pts.length; i++)
        if (s <= pts[i][0])
          return lerp(
            pts[i - 1][1],
            pts[i][1],
            jaevn ? jaevnt((s - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0])) : smooth(pts[i - 1][0], pts[i][0], s),
          );
      return pts[pts.length - 1][1];
    };
    for (let i = 0; i < n; i++) this.pm[i] = -Math.tan(ang(S0 + i) * DEG);
    const z = -S0;
    this.ph[z] = 0;
    const seg = (i) => {
      const s = S0 + i;
      return -(Math.tan(ang(s) * DEG) + 4 * Math.tan(ang(s + 0.5) * DEG) + Math.tan(ang(s + 1) * DEG)) / 6;
    };
    for (let i = z; i < n - 1; i++) this.ph[i + 1] = this.ph[i] + seg(i);
    for (let i = z; i > 0; i--) this.ph[i - 1] = this.ph[i] - seg(i - 1);
    // Fjeldet ved siden af følger bakken i store træk, men ikke hver terrasse. Ellers ligner skovsiden et vaskebræt.
    this.pb = null;
    if (this.map.glat) {
      const r = Math.round(this.map.glat / 2);
      let a = this.ph;
      for (let q = 0; q < 3; q++) {
        const b = new Float64Array(n);
        let sum = 0,
          m = 0;
        for (let i = 0; i < r; i++) ((sum += a[i]), m++);
        for (let i = 0; i < n; i++) {
          if (i + r < n) ((sum += a[i + r]), m++);
          if (i - r - 1 >= 0) ((sum -= a[i - r - 1]), m--);
          b[i] = sum / m;
        }
        a = b;
      }
      this.pb = a;
    }
  }

  /** Midterlinjens højde; `this._m` = hældning dh/ds. */
  #prof(s) {
    let f = clamp(s, S0, S1 - 1.001) - S0;
    const i = Math.floor(f);
    f -= i;
    const a = this.ph[i],
      b = this.ph[i + 1],
      m0 = this.pm[i],
      m1 = this.pm[i + 1],
      f2 = f * f,
      f3 = f2 * f;
    this._m = (6 * f2 - 6 * f) * (a - b) + (3 * f2 - 4 * f + 1) * m0 + (3 * f2 - 2 * f) * m1;
    return (2 * f3 - 3 * f2 + 1) * a + (f3 - 2 * f2 + f) * m0 + (3 * f2 - 2 * f3) * b + (f3 - f2) * m1;
  }

  #off(x, s) {
    const d = Math.abs(x) - this.half;
    if (d <= 0) return 0;
    const w = smooth(0, 16, d),
      bank = d < 15 ? 0.012 * d * d : 2.7 + 0.36 * (d - 15);
    let g = 0;
    if (this.pb) {
      const f = clamp(s, S0, S1 - 1.001) - S0,
        i = Math.floor(f);
      g = (lerp(this.pb[i], this.pb[i + 1], f - i) - lerp(this.ph[i], this.ph[i + 1], f - i)) * smooth(1, 30, d);
    }
    return (
      g +
      bank * (this.map.side ?? 1) * smooth(-60, 30, s) +
      w * (fbm(this.noise, x * 0.04, s * 0.04, 2) * 1.5 + this.noise(x * 0.13, s * 0.13) * 0.12)
    );
  }

  /** Grundhøjde uden hop. */
  base(x, s) {
    return this.#prof(s) + this.#off(x, s);
  }

  powder(x, z) {
    const d = Math.abs(x) - this.half - 1;
    if (d <= 0) return 0;
    return this.powderMax * smooth(0, 9, d) * (0.8 + 0.2 * this.noise(x * 0.09 + 40, -z * 0.09));
  }

  #axis(o) {
    const y = (o.yaw || 0) * DEG;
    return { x0: o.x, s0: o.s, c: Math.cos(y), n: Math.sin(y), yaw: y };
  }

  #buildKicker(o) {
    const P = { ...KICKERS[o.size || 'M'], ...(o.params || {}) },
      ax = this.#axis(o);
    const at = (u) => this.base(ax.x0 + ax.n * u, ax.s0 + ax.c * u);
    const slope = (u) => (at(u + 0.25) - at(u - 0.25)) / 0.5;
    const a0 = Math.atan(slope(0)),
      th = P.angle * DEG,
      Lt = P.radius * (th - a0),
      L = Lt + P.straight;
    const nR = Math.ceil(L / DU),
      ramp = new Float32Array(nR + 1);
    let y = at(0);
    // Krumningen vokser blødt ind (klotoide), holder, og slipper blødt før det lige stykke, så rytteren ikke får et slag i overgangen.
    const E1 = 0.42,
      E2 = 0.14,
      area = 1 - E1 / 2 - E2 / 2;
    const ang = (u) => {
      if (u >= Lt) return th;
      const t = u / Lt,
        q = 1 - t;
      const k = t < E1 ? (t * t) / (2 * E1) : t < 1 - E2 ? t - E1 / 2 : area - (q * q) / (2 * E2);
      return lerp(a0, th, clamp(k / area, 0, 1));
    };
    for (let i = 1; i <= nR; i++) {
      y += (Math.tan(ang(((i - 0.5) * L) / nR)) * L) / nR;
      ramp[i] = Math.max(0, y - at((i * L) / nR));
    }
    const lipY = at(L) + ramp[nR],
      K = 3 + P.gap * 0.12,
      total = P.gap + P.landLen + 26;
    const nL = Math.ceil(total / DU),
      land = new Float32Array(nL + 1);
    let yl = lipY - P.drop;
    const angL = (w) => lerp(P.deck, P.land, smooth(P.gap - K * 0.5, P.gap + K * 0.5, w)) * DEG;
    for (let i = 0; i <= nL; i++) {
      const w = i * DU;
      if (i) yl -= Math.tan(angL(w - DU / 2)) * DU;
      const k = 2.6,
        rel = smax(yl - at(L + w), 0, k);
      land[i] = rel < 1e-4 ? 0 : rel;
      if (i * DU > P.gap + 5 && yl - at(L + w) < -k) {
        for (let j = i; j <= nL; j++) land[j] = 0;
        break;
      }
    }
    let end = nL;
    while (end > 1 && land[end] === 0) end--;
    const k = {
      o,
      P,
      ...ax,
      L,
      ramp,
      nR,
      land,
      nL: end + 1,
      landLen: (end + 1) * DU,
      lipRel: ramp[nR],
      lipY,
      halfW: P.width / 2,
      halfL: P.landWidth / 2,
      sideR: 1.7,
      sideL: 0.75,
      kind: 'kicker',
    };
    k.knuckle = L + P.gap;
    k.end = L + k.landLen;
    k.reach = Math.max(k.halfW, k.halfL) + 26;
    // så langt ud til siden når blokken, hvor den er højest. Uden for den afstand er der kun flad piste
    const ud = (h, side) => (h + Math.sqrt(h * h + 2 * side * h)) / (2 * side);
    k.fri = Math.max(k.halfW + ud(k.lipRel, k.sideR), k.halfL + ud(Math.max(...land), k.sideL));
    k.lip = { x: ax.x0 + ax.n * L, z: -(ax.s0 + ax.c * L), y: lipY };
    return k;
  }

  #buildRail(o) {
    const ax = this.#axis(o),
      n = Math.max(2, Math.ceil(o.len / 0.4)),
      pts = [];
    let x = ax.x0,
      s = ax.s0,
      yaw = ax.yaw;
    const h = o.h,
      h2 = o.h2 ?? o.h,
      rel0 = (t) => {
        switch (o.shape) {
          case 'down':
            return lerp(h, h2, t);
          case 'kink':
            return t < 0.34 ? h : t < 0.67 ? lerp(h, h2, (t - 0.34) / 0.33) : h2;
          case 'dfd': {
            // ned, vandret, ned. Det flade stykke skal være fladt i rummet, så det stiger i forhold til bakken
            const fald = (this.ground(ax.x0, ax.s0) - this.ground(ax.x0 + ax.n * o.len, ax.s0 + ax.c * o.len)) / o.len,
              a = h * 0.5,
              b = Math.min(h + 0.4, a + fald * 0.8 * 0.28 * o.len);
            return t < 0.36
              ? lerp(h, a, t / 0.36)
              : t < 0.64
                ? lerp(a, b, (t - 0.36) / 0.28)
                : lerp(b, h2, (t - 0.64) / 0.36);
          }
          case 'rainbow':
            return h + (o.arc ?? 0.8) * Math.sin(Math.PI * t);
          default:
            return h;
        }
      },
      // de store rails (med `v`) har runde knæk på et par meter, så han kan suge dem op i fart
      rel = o.v
        ? (t) => [-1, -0.5, 0, 0.5, 1].reduce((a, q) => a + rel0(clamp(t + (q * 1.1) / o.len, 0, 1)), 0) / 5
        : rel0;
    const st = o.len / n,
      bend = o.shape === 'curve' ? (o.bend ?? 35) * DEG : 0;
    // Et rail er lige i rummet: følg en ret linje mellem jordpunkterne i enderne, ikke hver bule.
    const xe = [],
      se = [];
    for (let i = 0; i <= n; i++) {
      xe.push(x);
      se.push(s);
      const a = yaw + bend * ((i + 0.5) / n);
      x += Math.sin(a) * st;
      s += Math.cos(a) * st;
    }
    const g0 = this.ground(xe[0], se[0]),
      g1 = this.ground(xe[n], se[n]);
    if (o.shape === 'long') {
      // Et langt, tykt rør, der følger sneen hen over knækket og ned ad landingen i en blød bue. h er højden over sneen.
      // Den øverste ende kommer op af sneen, så den, der lander kort, glider op på røret i stedet for at ramme enden af det.
      const G = xe.map((x0, i) => this.ground(x0, se[i])),
        r = Math.max(1, Math.round(3.5 / st)),
        hent = (Y, i) => (i < 0 ? 2 * Y[0] - Y[-i] : i > n ? 2 * Y[n] - Y[2 * n - i] : Y[i]);
      let Y = G.map((g) => g + h);
      for (let q = 0; q < 7; q++) {
        const F = Y;
        Y = F.map((_, i) => {
          let a = 0;
          for (let j = -r; j <= r; j++) a += hent(F, i + j);
          return a / (2 * r + 1);
        });
        if (q < 6) Y = Y.map((y, i) => Math.max(y, G[i] + h * 0.8));
      }
      for (let i = 0; i <= n; i++) pts.push({ x: xe[i], z: -se[i], y: lerp(G[i] - 0.3, Y[i], smooth(0, 5, i * st)) });
    } else for (let i = 0; i <= n; i++) pts.push({ x: xe[i], z: -se[i], y: lerp(g0, g1, i / n) + rel(i / n) });
    let smin = Infinity,
      smax2 = -Infinity,
      xmin = Infinity,
      xmax = -Infinity;
    for (const p of pts) {
      smin = Math.min(smin, -p.z);
      smax2 = Math.max(smax2, -p.z);
      xmin = Math.min(xmin, p.x);
      xmax = Math.max(xmax, p.x);
    }
    const seg = [];
    let run = 0;
    for (let i = 0; i < n; i++) {
      const a = pts[i],
        b = pts[i + 1],
        dx = b.x - a.x,
        dy = b.y - a.y,
        dz = b.z - a.z,
        l = Math.hypot(dx, dy, dz);
      seg.push({ ax: a.x, ay: a.y, az: a.z, dx: dx / l, dy: dy / l, dz: dz / l, l, run });
      run += l;
    }
    const r = { o, pts, seg, len: run, hw: o.w / 2, tube: o.profile !== 'box', smin, smax: smax2, xmin, xmax };
    if (o.ramp) {
      // Snerampen løfter rytteren blødt op i railets højde og ender i railets egen retning, så man kører ind på det og ikke hen over det.
      // `v` er farten, railet er lagt til. Rampen er så lang, at sneen stadig bærer ham øverst på den, ellers flyver han hen over railet.
      const L = Math.max(3.2 + o.h * 6.2, o.v ? 1.12 * o.v * Math.sqrt(o.h) : 0),
        gap = 0.3,
        k = { x0: ax.x0 - ax.n * (L + gap), s0: ax.s0 - ax.c * (L + gap), c: ax.c, n: ax.n, yaw: ax.yaw };
      const nR = Math.ceil(L / DU),
        ramp = new Float32Array(nR + 1),
        top = o.h + 0.025,
        m1 = clamp((rel(0.03) - rel(0)) / (0.03 * o.len), -0.1, 0.35);
      for (let i = 0; i <= nR; i++) {
        const t = i / nR;
        ramp[i] = Math.max(0, top * t * t * (3 - 2 * t) + m1 * L * (t * t * t - t * t));
      }
      r.rampK = {
        ...k,
        o,
        L,
        ramp,
        nR,
        land: null,
        nL: 0,
        landLen: 0,
        lipRel: top,
        halfW: 1.1,
        halfL: 0,
        sideR: 1.3,
        sideL: 1,
        kind: 'railramp',
        rail: r,
        reach: 4,
        end: L,
      };
      r.rampK.lip = {
        x: ax.x0 - ax.n * gap,
        z: -(ax.s0 - ax.c * gap),
        y: this.ground(ax.x0 - ax.n * gap, ax.s0 - ax.c * gap) + top,
      };
    }
    return r;
  }

  /** Hoppets højde over grunden i (x,s). Sætter _fu/_fv (gradient langs/tværs) og _onRamp. */
  #feature(k, x, s, noRamp) {
    const dx = x - k.x0,
      ds = s - k.s0,
      u = dx * k.n + ds * k.c;
    if (u < 0 || u > k.end) return 0;
    const v = dx * k.c - ds * k.n,
      av = Math.abs(v);
    if (av > k.reach) return 0;
    let rel,
      g,
      hw,
      side,
      ramp = false;
    if (u <= k.L) {
      if (noRamp) return 0;
      const f = (u / k.L) * k.nR,
        i = Math.min(Math.floor(f), k.nR - 1);
      g = ((k.ramp[i + 1] - k.ramp[i]) * k.nR) / k.L;
      rel = k.ramp[i] + (k.ramp[i + 1] - k.ramp[i]) * (f - i);
      hw = k.halfW;
      side = k.sideR;
      ramp = true;
    } else {
      if (!k.land) return 0;
      const f = (u - k.L) / DU,
        i = Math.min(Math.floor(f), k.nL - 1);
      g = (k.land[i + 1] - k.land[i]) / DU;
      rel = k.land[i] + (k.land[i + 1] - k.land[i]) * (f - i);
      hw = k.halfL;
      side = k.sideL;
    }
    let gv = 0;
    if (av > hw) {
      const e = av - hw;
      rel -= (side * e * e) / (e + 0.5);
      gv = ((-side * (e * e + e)) / ((e + 0.5) * (e + 0.5))) * Math.sign(v);
    }
    if (rel <= 0) return 0;
    if (!ramp && av > k.halfW) {
      // Ved siden af rampen stiger bordet blødt fra pisten, så man aldrig kører ind i en mur af sne.
      const D = Math.min((k.knuckle - k.L) * 0.7, Math.max(2.5, k.lipRel / 0.5)),
        a = clamp((u - k.L) / D, 0, 1),
        b = clamp((av - k.halfW) / 0.9, 0, 1),
        A = a * a * (3 - 2 * a),
        B = b * b * (3 - 2 * b),
        fac = 1 - B * (1 - A);
      g = g * fac + (rel * B * (6 * a - 6 * a * a)) / D;
      gv = gv * fac - (rel * (1 - A) * (6 * b - 6 * b * b) * Math.sign(v)) / 0.9;
      rel *= fac;
    }
    this._fu = g;
    this._fv = gv;
    this._ramp = ramp;
    return rel;
  }

  /** Hård sneoverflade (uden pudder). noRamp: til terrænmesh, hvor hoppene tegnes som egne mesh. */
  height(x, z, noRamp = false) {
    const s = -z;
    let r = 0;
    if (this.spande) {
      if (!noRamp)
        for (const k of this.ramps) {
          const f = this.#feature(k, x, s, false);
          if (f > r) r = f;
        }
      return this.ground(x, s) + r;
    }
    for (const k of this.ramps) {
      const f = this.#feature(k, x, s, noRamp);
      if (f > r) r = f;
    }
    return this.base(x, s) + r;
  }

  visible(x, z, noRamp = false) {
    return this.height(x, z, noRamp) + this.powder(x, z);
  }

  /** Højde + normal. out = {h, nx, ny, nz, ramp, f} */
  sample(x, z, out) {
    const s = -z;
    let h = this.#prof(s),
      gs = this._m,
      gx = 0;
    if (Math.abs(x) > this.half - 0.2) {
      const o = this.#off(x, s),
        e = 0.15;
      gx = (this.#off(x + e, s) - this.#off(x - e, s)) / (2 * e);
      gs += (this.#off(x, s + e) - this.#off(x, s - e)) / (2 * e);
      h += o;
    }
    let r = 0,
      k0 = null,
      fu = 0,
      fv = 0,
      ramp = false,
      form = null;
    if (this.spande) {
      const { borde: L, laeber } = this.#spand(s);
      for (let i = 0; i < L.length; i++) {
        const y = hoejest(L[i], x, s, h),
          f = L[i].bedst;
        if (!f) continue;
        const h0 = h;
        h = laeg(f, h, y);
        const a = f._a;
        if (a <= 0) continue;
        let fx = f._gx,
          fs = f._gs;
        if (f._w < 1) {
          const w = f._w,
            q = (f._y - h0) * f._dw;
          fx = gx + (fx - gx) * w + q * f._s;
          fs = gs + (fs - gs) * w + q * f._c;
        }
        gx += (fx - gx) * a + f._kv * f._c;
        gs += (fs - gs) * a - f._kv * f._s;
        if (a > 0.5) form = f;
      }
      if (laeber.length) {
        _g.h = h;
        _g.gx = gx;
        _g.gs = gs;
        _g.k = null;
        _g.ramp = false;
        _g.gr = form ? form.gr : null;
        laegLaeber(laeber, x, s, _g);
        h = _g.h;
        gx = _g.gx;
        gs = _g.gs;
        if (_g.k) {
          form = _g.k;
          ramp = _g.ramp;
        }
      }
    }
    for (let i = 0; i < this.ramps.length; i++) {
      const k = this.ramps[i],
        f = this.#feature(k, x, s, false);
      if (f > r) {
        r = f;
        k0 = k;
        fu = this._fu;
        fv = this._fv;
        ramp = this._ramp;
      }
    }
    if (k0) {
      gx += fu * k0.n + fv * k0.c;
      gs += fu * k0.c - fv * k0.n;
    }
    // dh/dz = -dh/ds
    const nx = -gx,
      nz = gs,
      l = 1 / Math.sqrt(nx * nx + 1 + nz * nz);
    out.h = h + r;
    out.nx = nx * l;
    out.ny = l;
    out.nz = nz * l;
    out.ramp = ramp;
    out.k = k0 ?? form;
    return out;
  }
}

const _g = { h: 0, gx: 0, gs: 0, k: null, ramp: false, gr: null };

/** Kaster en kugle fra kanten og finder landing: bruges til at måle hoppene og til rytterens forudsigelse. */
export function ballistic(terrain, p, v, drag = 0.0045, dt = 1 / 60, tmax = 6, clear = 0) {
  let { x, y, z } = p,
    vx = v.x,
    vy = v.y,
    vz = v.z,
    t = 0;
  const o = {};
  while (t < tmax) {
    const sp = Math.hypot(vx, vy, vz),
      a = drag * sp;
    vx -= a * vx * dt;
    vy -= (9.81 + a * vy) * dt;
    vz -= a * vz * dt;
    x += vx * dt;
    y += vy * dt;
    z += vz * dt;
    t += dt;
    if (t > 0.05) {
      const h = terrain.height(x, z);
      if (y - clear <= h) {
        terrain.sample(x, z, o);
        const vn = vx * o.nx + vy * o.ny + vz * o.nz;
        return { t, x, y: h, z, vx, vy, vz, nx: o.nx, ny: o.ny, nz: o.nz, vn, efh: (vn * vn) / 19.62 };
      }
    }
  }
  return { t, x, y, z, vx, vy, vz, nx: 0, ny: 1, nz: 0, vn: 0, efh: 0, none: true };
}
