/**
 * The shapes of the park: snow, jumps, rails, lift, gate, trees and mountains. This is `render/world.js` of Crab Park
 * without its materials and its light. It only runs on the computer of the developer: `bake.mjs` writes what it
 * builds into a file for the game.
 */
import { BoxGeometry, BufferAttribute, BufferGeometry, CircleGeometry, ConeGeometry, CylinderGeometry, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, PlaneGeometry, Quaternion, TorusGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DU, SKRAENT, kantH, kantV, side, sted } from '../../src/core/former.js';
import { clamp, lerp, makeNoise, smooth } from '../../src/core/math.js';

const V = (x, y, z) => new Vector3(x, y, z);
/** Stands for a material: the bake sorts the shapes by it. */
const stuff = (kind, more = {}) => ({ kind, ...more });
const coat = (color, gloss = 0) => stuff('solid', { color, gloss });

export class World {
  constructor(terrain) {
    this.terrain = terrain;
    this.course = new Group();
    this.mSnow = stuff('snow');
    this.mRamp = stuff('ramp');
    this.mLine = stuff('line');
    this.mFar = stuff('far');
    this.mTree = stuff('tree');
    this.build();
  }

  // ------------------------------------------------------------------ bane
  build() {
    const T = this.terrain;
    this.noise = makeNoise((T.map.seed ?? 11) + 5);
    this.#far();
    for (const k of T.kickers) k.type ? this.#laebe(k) : this.#ramp(k, true);
    for (const f of T.former) if (f.type !== 'laebe') this.#bord(f);
    for (const o of T.map.objects) if (o.type === 'tryk') this.#sneTryk(o);
    for (const k of T.knaek) if (k.o?.type === 'knaek') this.#bakkeknaek(k);
    for (const r of T.rails) this.#rail(r);
    this.#trees();
    this.#props();
  }

  /** Synlig sne, inkl. pudder. Hoppenes ramper og de skulpterede former er egne mesh. */
  #h(x, z) {
    const T = this.terrain;
    return (T.spande ? T.base(x, -z) : T.height(x, z, true)) + T.powder(x, z);
  }

  /** How high the snow is that one sees, without jumps. */
  high(x, z) {
    return this.#h(x, z);
  }

  #ramp(k, dye) {
    const T = this.terrain,
      st = k.kind === 'kicker' ? 0.2 : 0.14,
      W = k.halfW + k.lipRel / k.sideR + 1.1,
      nu = Math.max(6, Math.ceil(k.L / st)),
      nv = Math.ceil((2 * W) / st),
      p = [],
      nr = [],
      dy = [],
      idx = [],
      S = {},
      at = (u, v) => [k.x0 + k.n * u + k.c * v, -(k.s0 + k.c * u - k.n * v)];
    for (let i = 0; i <= nu; i++)
      for (let j = 0; j <= nv; j++) {
        const u = Math.min(k.L - 1e-4, (i / nu) * k.L + 1e-4),
          v = (j / nv) * 2 * W - W,
          [x, z] = at(u, v),
          h0 = T.base(x, -z) + T.powder(x, z),
          ri = Math.min(k.nR, (u / k.L) * k.nR),
          r0 = Math.min(k.nR - 1, Math.floor(ri)),
          e0 = Math.max(0, Math.abs(v) - k.halfW),
          rel = k.ramp[r0] + (k.ramp[r0 + 1] - k.ramp[r0]) * (ri - r0) - (k.sideR * e0 * e0) / (e0 + 0.5);
        T.sample(x, z, S);
        // siderne fortsætter ned under pisten, så snittet mod sneen bliver en ren linje
        const on = rel > 0;
        p.push(x, h0 + Math.max(rel, -0.35) + 0.004, z);
        nr.push(S.nx, S.ny, S.nz);
        const e = k.L - u;
        // blå linje på kanten og i siderne, så man kan se hoppet i fart
        let d = 0;
        if (dye)
          d =
            k.kind === 'kicker'
              ? Math.max(
                  smooth(0.42, 0.3, e),
                  smooth(0.13, 0.05, Math.abs(Math.abs(v) - k.halfW + 0.14)) * 0.95,
                  smooth(0.16, 0.06, Math.abs(e - 2.2)) * 0.8,
                )
              : smooth(0.24, 0.12, e) * 0.9;
        dy.push(on && Math.abs(v) <= k.halfW + 0.05 ? d : 0);
      }
    const M = nv + 1;
    for (let i = 0; i < nu; i++)
      for (let j = 0; j < nv; j++) {
        const a = i * M + j;
        idx.push(a, a + 1, a + M, a + 1, a + M + 1, a + M);
      }
    // forsiden (den lodrette væg under kanten)
    const b0 = p.length / 3,
      rows = 5;
    for (let r = 0; r <= rows; r++)
      for (let j = 0; j <= nv; j++) {
        const v = (j / nv) * 2 * W - W,
          [x, z] = at(k.L - 1e-4, v),
          e0 = Math.max(0, Math.abs(v) - k.halfW),
          h0 = T.base(x, -z) + T.powder(x, z),
          top = h0 + 0.004 + Math.max(-0.35, k.lipRel - (k.sideR * e0 * e0) / (e0 + 0.5)),
          bot = h0 - 0.4,
          t = r / rows,
          b = 0.16 * t * k.lipRel * 0.3,
          y = lerp(Math.max(top, bot), bot, t);
        p.push(x + k.n * b, y, z - k.c * b);
        nr.push(k.n * 0.96, 0.25, -k.c * 0.96);
        dy.push(0);
      }
    for (let r = 0; r < rows; r++)
      for (let j = 0; j < nv; j++) {
        const a = b0 + r * M + j;
        idx.push(a, a + 1, a + M, a + 1, a + M + 1, a + M);
      }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(Float32Array.from(p), 3));
    g.setAttribute('normal', new BufferAttribute(Float32Array.from(nr), 3));
    g.setAttribute('dye', new BufferAttribute(Float32Array.from(dy), 1));
    g.setIndex(idx);
    const m = new Mesh(g, this.mRamp);
    m.castShadow = m.receiveShadow = true;
    this.course.add(m);
    if (k.kind === 'kicker') this.#landing(k);
  }

  /** Samler punkter, normaler og farve til et mesh af sne med malede linjer. */
  #sneMesh(p, nr, dy, idx, mat) {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(Float32Array.from(p), 3));
    g.setAttribute('normal', new BufferAttribute(Float32Array.from(nr), 3));
    g.setAttribute('dye', new BufferAttribute(Float32Array.from(dy), 1));
    g.setIndex(idx);
    const m = new Mesh(g, mat);
    m.castShadow = mat === this.mRamp;
    m.receiveShadow = true;
    this.course.add(m);
    return m;
  }

  /**
   * Et afsæt med sine sider. Hver side går fra banens kant til dér, hvor den møder sneen ved siden af: op ad skrænten, hvis banen er skåret ned i bordet, ellers ned ad væggen.
   * Mødestedet findes for hver række, så kanten er en linje i nettet og står skarpt. Bagsiden under kanten er lodret.
   */
  #laebe(k) {
    const T = this.terrain,
      p = [],
      nr = [],
      dy = [],
      idx = [],
      o = {},
      SK = [0, 0.02, 0.05, 0.1, 0.17, 0.27, 0.4, 0.55, 0.72, 0.87, 1], // så langt ud ad siden, 1 = mødestedet
      EFTER = [0.12, 0.6, 1.25, 1.3], // og lidt ind over bordet, så dets egne kanter bliver dækket
      nm = Math.max(2, Math.round((k.b0 - k.a0 - 0.6) / 1.5)),
      midt = [
        k.a0 + 0.06,
        k.a0 + 0.14,
        ...Array.from({ length: nm + 1 }, (_, i) => lerp(k.a0 + 0.3, k.b0 - 0.3, i / nm)),
        k.b0 - 0.14,
        k.b0 - 0.06,
      ],
      nu = Math.ceil(k.L / 0.5),
      U = [...Array.from({ length: nu }, (_, i) => (i / nu) * k.L), k.L - 0.3, k.L - 0.14, k.L - 1e-3].sort(
        (a, b) => a - b,
      ),
      N = SK.length + EFTER.length,
      M = N * 2 + midt.length,
      Y = (u) => {
        const f = Math.min(k.Y.length - 1.001, u / DU),
          i = Math.floor(f);
        return [k.Y[i] + (k.Y[i + 1] - k.Y[i]) * (f - i), (k.Y[i + 1] - k.Y[i]) / DU];
      },
      put = (x, y, s, gx, gs, d) => {
        const l = 1 / Math.hypot(gx, 1, gs);
        p.push(x, y, -s);
        nr.push(-gx * l, l, gs * l);
        dy.push(d);
      };
    // siden ved u: d = -1 venstre, 1 højre. Giver retning (1 = op ad skrænten, -1 = ned ad væggen) og afstanden til mødestedet
    const moede = (u, d) => {
        const [y] = Y(u),
          kant = d < 0 ? k.a0 : k.b0,
          jord = (e) => {
            const [x, s] = sted(k, u, kant + d * e),
              h = T.bund(x, s);
            return T.gr === null || T.gr === k.gr ? h : T.base(x, s) - 0.3;
          },
          [nx, ns] = sted(k, u, kant + d * 0.3),
          nabo = T.nabobane(k, nx, ns);
        // ligger der en anden bane lige op ad denne, går siden kun ned til den. Er naboen højest, er det naboens side, man ser
        if (nabo !== null) {
          let e = 0;
          while (e < 8 && y - side(k, u, e, d > 0)[0] > nabo - 0.1) e += 0.02;
          return [0, e];
        }
        if (jord(0) > y) return [1, SKRAENT]; // op ad skrænten til bordet
        let a = 0;
        for (let e = 0.1; e < 26; e += 0.1) {
          const h = y - side(k, u, e, d > 0)[0];
          if (h <= jord(e)) {
            let b = e;
            for (let q = 0; q < 12; q++) {
              const m = (a + b) / 2;
              if (y - side(k, u, m, d > 0)[0] <= jord(m)) b = m;
              else a = m;
            }
            return [-1, b];
          }
          a = e;
        }
        return [-1, a];
      },
      R = U.map((u) => [moede(u, -1), moede(u, 1)]);
    k.moede = { U, R };
    U.forEach((u, q) => {
      const [y, gu] = Y(u),
        r = k.L - u,
        op = smooth(0.35, 0.6, (u - k.L + k.Lk) / k.Lk),
        kantside = (d) => {
          const [vej, E] = R[q][d < 0 ? 0 : 1],
            kant = d < 0 ? k.a0 : k.b0,
            put1 = [];
          for (const t of SK) {
            const e = t * E,
              [x, s] = sted(k, u, kant + d * e);
            if (vej > 0 && e > 0) {
              // skrænten er den samme flade, som skiene kører på
              T.sample(x, -s, o);
              put1.push([x, o.h + 0.006, s, -o.nx / o.ny, o.nz / o.ny, 0]);
              continue;
            }
            const [f, g] = side(k, u, e, d > 0);
            put1.push([x, y - f + 0.006, s, gu * k.n - g * d * k.c, gu * k.c + g * d * k.n, e < 0.05 ? op * 0.9 : 0]);
          }
          for (const e1 of EFTER) {
            const [x, s] = sted(k, u, kant + d * (E + e1));
            T.sample(x, -s, o);
            const jord = T.bund(x, s),
              egen = T.gr === null || T.gr === k.gr;
            put1.push([
              x,
              vej
                ? (egen ? jord : T.base(x, s) - 0.3) + (e1 > 1.28 ? -0.35 : 0.006)
                : Math.min(y - side(k, u, E, d > 0)[0], T.bund(x, s)) - 0.5,
              s,
              -o.nx / o.ny,
              o.nz / o.ny,
              0,
            ]);
          }
          return put1;
        };
      for (const v of kantside(-1).reverse()) put(...v);
      for (const v of midt) {
        const [x, s] = sted(k, u, v);
        // blå linje på kanten og langs siderne, så man kan se afsættet i fart
        put(
          x,
          y + 0.006,
          s,
          gu * k.n,
          gu * k.c,
          Math.max(
            smooth(0.44, 0.32, r),
            op * 0.9 * smooth(0.2, 0.11, Math.min(v - k.a0, k.b0 - v)),
            0.75 * smooth(0.16, 0.06, Math.abs(r - 2.6)),
          ),
        );
      }
      for (const v of kantside(1)) put(...v);
    });
    for (let i = 0; i < U.length - 1; i++)
      for (let j = 0; j < M - 1; j++) {
        const a = i * M + j;
        idx.push(a, a + 1, a + M, a + 1, a + M + 1, a + M);
      }
    // bagsiden: fra den øverste række lodret ned i bordet
    const sid = (U.length - 1) * M,
      b0 = p.length / 3,
      RK = 6;
    for (let r = 0; r <= RK; r++)
      for (let j = 0; j < M; j++) {
        const q = (sid + j) * 3,
          x = p[q],
          s = -p[q + 2],
          bot = Math.min(p[q + 1], T.bund(x + k.n * 0.8, s + k.c * 0.8) - 0.5),
          t = r / RK,
          b = 0.25 * t;
        p.push(x + k.n * b, lerp(p[q + 1], bot, t), -(s + k.c * b));
        nr.push(k.n * 0.97, 0.24, -k.c * 0.97);
        dy.push(0);
      }
    for (let r = 0; r < RK; r++)
      for (let j = 0; j < M - 1; j++) {
        const a = b0 + r * M + j;
        idx.push(a, a + 1, a + M, a + 1, a + M + 1, a + M);
      }
    this.#sneMesh(p, nr, dy, idx, this.mRamp);
  }

  /** Et bord eller en kuppel. Hvor et afsæt er skåret ned i bordet, dykker nettet ned under det, og uden for formen dykker det ned under bakken. */
  #bord(F) {
    const T = this.terrain,
      p = [],
      nr = [],
      dy = [],
      idx = [],
      o = {},
      rund = F.type === 'kuppel',
      ud = rund ? 0 : F.ud + 1,
      a = rund ? 0 : Math.min(F.a0, F.a1),
      b = rund ? 0 : Math.max(F.b0, F.b1);
    let U, V, at;
    if (rund) {
      U = Array.from({ length: 19 }, (_, i) => ((F.r + 0.5) * i) / 18);
      V = Array.from({ length: 49 }, (_, i) => (i / 48) * 2 * Math.PI);
      at = (r, w) => [F.x0 + Math.cos(w) * r, F.s0 + Math.sin(w) * r];
    } else {
      const E = [
          0, 0.06, 0.14, 0.26, 0.44, 0.7, 1.05, 1.5, 2.1, 2.8, 3.6, 4.5, 5.5, 6.7, 8, 9.6, 11.4, 13.5, 16, 19, 22,
        ].filter((e) => e < ud),
        smal = F.a0 !== F.a1 || F.b0 !== F.b1,
        n = Math.ceil((b - a) / 1.6),
        nu = Math.ceil(F.U / 0.7);
      U = Array.from({ length: nu + 1 }, (_, i) => (i / nu) * F.U);
      // tværs over: fra venstre til højre kant ved netop dette u, så kanten altid ligger på en linje i nettet
      V = [
        ...E.slice(1)
          .map((e) => -1e3 - e)
          .reverse(),
        ...Array.from({ length: n + 1 }, (_, i) => i / n),
        ...E.slice(1).map((e) => 1e3 + e),
      ];
      at = (u, q) => {
        const va = smal ? kantV(F, u) : F.a0,
          vb = smal ? kantH(F, u) : F.b0;
        return sted(F, u, q <= -1e3 ? va + (q + 1e3) : q >= 1e3 ? vb + (q - 1e3) : lerp(va, vb, q));
      };
    }
    const M = V.length;
    for (const u of U)
      for (const v of V) {
        const [x, s] = at(u, v),
          h = T.egen(F, x, s),
          y = T.udskaering(F.gr, x, s, h, 0.25),
          g = T.base(x, s) + T.powder(x, -s),
          D = 0.12,
          gx = (T.egen(F, x + D, s) - T.egen(F, x - D, s)) / (2 * D),
          gs = (T.egen(F, x, s + D) - T.egen(F, x, s - D)) / (2 * D),
          l = 1 / Math.hypot(gx, 1, gs);
        p.push(x, y !== null ? Math.min(h, y) - 0.45 : h - g < 0.012 ? g - 0.25 : h + 0.003, -s);
        nr.push(-gx * l, l, gs * l);
        dy.push(0);
      }
    for (let i = 0; i < U.length - 1; i++)
      for (let j = 0; j < M - 1; j++) {
        const q = i * M + j;
        rund ? idx.push(q, q + M, q + 1, q + 1, q + M, q + M + 1) : idx.push(q, q + 1, q + M, q + 1, q + M + 1, q + M);
      }
    this.#sneMesh(p, nr, dy, idx, this.mRamp);
    if (rund && F.o.oeje) this.#oeje(F);
    if (!rund) this.#knaeklinje(F); // også dér, hvor man kommer fra et hop: linjerne viser i luften, hvor landingen er
  }

  /** Rød linje på knækket og blå mærker ned langs landingen. */
  #knaeklinje(F) {
    const T = this.terrain,
      p = [],
      nr = [],
      dy = [],
      idx = [],
      S = {},
      strip = (u0, u1, v0, v1, nu, nv, col) => {
        const b = p.length / 3;
        for (let i = 0; i <= nu; i++)
          for (let j = 0; j <= nv; j++) {
            const u = lerp(u0, u1, i / nu),
              q = lerp(v0, v1, j / nv),
              va = kantV(F, u),
              vb = kantH(F, u),
              [x, s] = sted(F, u, q < 0 ? va - q : vb - q);
            T.sample(x, -s, S);
            p.push(x, S.h + 0.022, -s);
            nr.push(S.nx, S.ny, S.nz);
            dy.push(col);
          }
        for (let i = 0; i < nu; i++)
          for (let j = 0; j < nv; j++) {
            const a = b + i * (nv + 1) + j;
            idx.push(a, a + 1, a + nv + 1, a + 1, a + nv + 2, a + nv + 1);
          }
      };
    // tværs over hele knækket
    const u = F.kn - (F.o.knaek ?? 3.2) / 2 + 0.3,
      n = Math.ceil((F.b0 - F.a0) / 0.5),
      b = p.length / 3;
    for (const du of [-0.15, 0.15])
      for (let j = 0; j <= n; j++) {
        const [x, s] = sted(F, u + du, lerp(kantV(F, u) + 0.4, kantH(F, u) - 0.4, j / n));
        T.sample(x, -s, S);
        p.push(x, S.h + 0.022, -s);
        nr.push(S.nx, S.ny, S.nz);
        dy.push(1.9);
      }
    for (let j = 0; j < n; j++) idx.push(b + j, b + j + 1, b + n + 1 + j, b + j + 1, b + n + 2 + j, b + n + 1 + j);
    for (let i = 1; i * 6 < F.landLen; i++)
      for (const s of [-1, 1]) strip(F.kn + i * 6 - 0.1, F.kn + i * 6 + 0.1, s * 0.4, s * 2.6, 2, 5, 0.85);
    this.#sneMesh(p, nr, dy, idx, this.mLine);
  }

  /** Et knæk i selve bakken får samme røde linje som bordene. */
  #bakkeknaek(k) {
    const T = this.terrain,
      p = [],
      nr = [],
      dy = [],
      idx = [],
      S = {},
      w = Math.min(k.halfW, T.half - 1),
      n = Math.ceil((w * 2) / 0.8);
    for (const du of [-0.15, 0.15])
      for (let j = 0; j <= n; j++) {
        const v = lerp(-w, w, j / n),
          x = k.lip.x + k.n * du + k.c * v,
          s = -k.lip.z + k.c * du - k.n * v;
        T.sample(x, -s, S);
        p.push(x, S.h + 0.022, -s);
        nr.push(S.nx, S.ny, S.nz);
        dy.push(1.9);
      }
    for (let j = 0; j < n; j++) idx.push(j, j + 1, n + 1 + j, j + 1, n + 2 + j, n + 1 + j);
    this.#sneMesh(p, nr, dy, idx, this.mLine);
  }

  /** Et stort tryk i farve lagt på selve sneen, som man gør ved konkurrencer. Det følger terrænet og kan køres hen over. navn: 'krabbe', 'logo' eller en tekst. w = bredde, l = længde ned ad bakken. */
  #sneTryk(o) {
    const T = this.terrain,
      p = [],
      nr = [],
      uv = [],
      idx = [],
      S = {},
      a = ((o.yaw || 0) * Math.PI) / 180,
      c = Math.cos(a),
      s0 = Math.sin(a),
      nu = Math.ceil(o.l / 0.5),
      nv = Math.ceil(o.w / 0.5);
    for (let i = 0; i <= nu; i++)
      for (let j = 0; j <= nv; j++) {
        const u = (i / nu - 0.5) * o.l,
          v = (j / nv - 0.5) * o.w,
          x = o.x + s0 * u + c * v,
          s = o.s + c * u - s0 * v;
        T.sample(x, -s, S);
        p.push(x, S.h + 0.024, -s);
        nr.push(S.nx, S.ny, S.nz);
        uv.push(j / nv, i / nu);
      }
    for (let i = 0; i < nu; i++)
      for (let j = 0; j < nv; j++) {
        const q = i * (nv + 1) + j;
        idx.push(q, q + 1, q + nv + 1, q + 1, q + nv + 2, q + nv + 1);
      }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(Float32Array.from(p), 3));
    g.setAttribute('normal', new BufferAttribute(Float32Array.from(nr), 3));
    g.setAttribute('uv', new BufferAttribute(Float32Array.from(uv), 2));
    g.setIndex(idx);
    const m = new Mesh(g, this.#snetrykMat(o));
    m.receiveShadow = true;
    this.course.add(m);
  }
  #snetrykMat(o) {
    return stuff('print', { name: o.navn, color: o.farve === 1 ? 1 : 0 });
  }

  /** Krabbens øje: et rundt vindue i en kuppel. Det vender op ad bakken mod rytteren og lyser om natten. */
  #oeje(F) {
    const r = F.o.oeje,
      ind = -Math.sign(F.x0) * 0.2,
      l = Math.hypot(ind, 1),
      t = 0.62, // så langt ude på kuplen sidder det, 0 = toppen
      d = V((ind / l) * t * F.r, F.h * Math.sqrt(1 - t * t), (t * F.r) / l),
      G = new Group(),
      ring = new Mesh(new TorusGeometry(r, r * 0.13, 14, 48), (this.mDark ??= coat(0x15181c, 0.1))),
      ror = new Mesh(
        new CylinderGeometry(r * 1.02, r * 1.1, r * 0.9, 48, 1, true),
        (this.mRamp0 ??= coat(0x1a2130, 0.1)),
      ),
      glas = new Mesh(new CircleGeometry(r * 0.99, 48), this.#oejeMat());
    ror.rotation.x = Math.PI / 2;
    ror.position.z = -r * 0.42;
    ring.castShadow = true;
    G.add(ring, ror, glas);
    G.position.set(F.x0 + d.x, F.yb + d.y + 0.15, -F.s0 + d.z);
    G.lookAt(F.x0 + d.x + ind * 10, F.yb + d.y + 0.15 + 2.6, -F.s0 + d.z + 10);
    G.translateZ(r * 0.2);
    this.course.add(G);
  }
  #oejeMat() {
    return stuff('picture', { name: 'eye' });
  }

  /** Malede linjer ved knækket og ned ad landingen. */
  #landing(k) {
    const T = this.terrain,
      p = [],
      nr = [],
      dy = [],
      idx = [],
      S = {};
    const strip = (u0, u1, v0, v1, nu, nv, col) => {
      const b = p.length / 3;
      for (let i = 0; i <= nu; i++)
        for (let j = 0; j <= nv; j++) {
          const u = lerp(u0, u1, i / nu),
            v = lerp(v0, v1, j / nv),
            x = k.x0 + k.n * u + k.c * v,
            z = -(k.s0 + k.c * u - k.n * v);
          T.sample(x, z, S);
          p.push(x, T.height(x, z, true) + 0.02, z);
          nr.push(S.nx, S.ny, S.nz);
          dy.push(col);
        }
      for (let i = 0; i < nu; i++)
        for (let j = 0; j < nv; j++) {
          const a = b + i * (nv + 1) + j;
          idx.push(a, a + 1, a + nv + 1, a + 1, a + nv + 2, a + nv + 1);
        }
    };
    const w = k.halfL - 0.4,
      kn = k.knuckle;
    strip(kn - 0.15, kn + 0.15, -w, w, 2, 40, 1.9);
    for (let i = 1; i * 5 < k.P.landLen * 0.75; i++)
      for (const s of [-1, 1]) strip(kn + i * 5 - 0.1, kn + i * 5 + 0.1, s * w, s * (w - 1.6), 2, 6, 0.85);
    for (const s of [-1, 1])
      strip(kn, kn + k.P.landLen * 0.75, s * w - 0.06, s * w + 0.06, Math.ceil(k.P.landLen * 1.5), 1, 0.8);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(Float32Array.from(p), 3));
    g.setAttribute('normal', new BufferAttribute(Float32Array.from(nr), 3));
    g.setAttribute('dye', new BufferAttribute(Float32Array.from(dy), 1));
    g.setIndex(idx);
    const m = new Mesh(g, this.mLine);
    m.receiveShadow = true;
    this.course.add(m);
  }

  #rail(r) {
    if (r.rampK) this.#ramp(r.rampK, true);
    const steel = (this.mSteel ??= coat(0xb9c2cc, 0.95)),
      paint = (this.mPaint ??= [0x111418, 0xd7263d, 0xf4a300, 0x1f6feb, 0x18a558].map(
        (c) => coat(c, 0.25),
      )),
      col = paint[this.terrain.rails.indexOf(r) % paint.length],
      up = V(0, 1, 0),
      geoS = [],
      geoP = [],
      T = this.terrain,
      P = r.pts.map((p) => V(p.x, p.y, p.z)),
      sweep = (prof, list, closed = true) => {
        // trækker et tværsnit langs railet
        const N = prof.length,
          p = [],
          idx = [];
        P.forEach((c, i) => {
          const a = P[Math.max(0, i - 1)],
            b = P[Math.min(P.length - 1, i + 1)],
            f = b.clone().sub(a).normalize(),
            x = f.clone().cross(up).normalize(),
            y = x.clone().cross(f);
          for (const [u, v] of prof) p.push(c.x + x.x * u + y.x * v, c.y + x.y * u + y.y * v, c.z + x.z * u + y.z * v);
        });
        for (let i = 0; i < P.length - 1; i++)
          for (let j = 0; j < (closed ? N : N - 1); j++) {
            const a = i * N + j,
              b = i * N + ((j + 1) % N);
            idx.push(a, b, a + N, b, b + N, a + N);
          }
        if (closed)
          for (const [o, fl] of [
            [0, 1],
            [(P.length - 1) * N, 0],
          ])
            for (let j = 1; j < N - 1; j++) fl ? idx.push(o, o + j + 1, o + j) : idx.push(o, o + j, o + j + 1);
        const g = new BufferGeometry();
        g.setAttribute('position', new BufferAttribute(Float32Array.from(p), 3));
        g.setIndex(idx);
        const h = g.toNonIndexed();
        h.computeVertexNormals();
        list.push(h);
      },
      /** Et rundt rør fra punkt i0 til i1 med bløde normaler, så det også ser rundt ud tæt på. kv = antal kanter, r0 = radius. */
      roer = (i0, i1, r0, kv, list) => {
        const p = [],
          nr = [],
          idx = [],
          M = kv + 1;
        for (let i = i0; i <= i1; i++) {
          const f = P[Math.min(P.length - 1, i + 1)]
              .clone()
              .sub(P[Math.max(0, i - 1)])
              .normalize(),
            x = f.clone().cross(up).normalize(),
            y = x.clone().cross(f);
          for (let j = 0; j <= kv; j++) {
            const a = (j / kv) * 6.2832,
              n = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(y, Math.sin(a)),
              q = P[i].clone().addScaledVector(y, -r.hw).addScaledVector(n, r0);
            p.push(q.x, q.y, q.z);
            nr.push(n.x, n.y, n.z);
          }
        }
        for (let i = 0; i < i1 - i0; i++)
          for (let j = 0; j < kv; j++)
            idx.push(i * M + j, i * M + M + j, i * M + j + 1, i * M + j + 1, i * M + M + j, i * M + M + j + 1);
        const g = new BufferGeometry();
        g.setAttribute('position', new BufferAttribute(Float32Array.from(p), 3));
        g.setAttribute('normal', new BufferAttribute(Float32Array.from(nr), 3));
        g.setIndex(idx);
        list.push(g.toNonIndexed());
        // endestykkerne
        for (const [i, d] of [
          [i0, -1],
          [i1, 1],
        ]) {
          if (i !== 0 && i !== P.length - 1) continue;
          const f = P[Math.min(P.length - 1, i + 1)]
              .clone()
              .sub(P[Math.max(0, i - 1)])
              .normalize()
              .multiplyScalar(d),
            o = (i - i0) * M * 3,
            m = P[i].clone().addScaledVector(up, -r.hw),
            q = [];
          for (let j = 0; j < kv; j++) {
            const a = [p[o + j * 3], p[o + j * 3 + 1], p[o + j * 3 + 2]],
              b = [p[o + j * 3 + 3], p[o + j * 3 + 4], p[o + j * 3 + 5]];
            q.push(m.x, m.y, m.z, ...(d > 0 ? [...a, ...b] : [...b, ...a]));
          }
          const c = new BufferGeometry();
          c.setAttribute('position', new BufferAttribute(Float32Array.from(q), 3));
          c.setAttribute(
            'normal',
            new BufferAttribute(
              Float32Array.from({ length: q.length }, (_, k) => [f.x, f.y, f.z][k % 3]),
              3,
            ),
          );
          list.push(c);
        }
      };
    const post = (c, w, d, list) => {
      const y0 = T.height(c.x, c.z, true) - 0.25,
        h = c.y - y0 - (r.tube ? r.hw * 1.2 : 0.14);
      if (h < 0.05) return;
      const g = new BoxGeometry(w, h, d).toNonIndexed();
      g.deleteAttribute('uv');
      g.translate(c.x, y0 + h / 2, c.z);
      list.push(g);
    };
    if (r.tube) {
      const lang = r.o.shape === 'long',
        E = P.length - 1;
      if (lang) {
        // de lange rør i landingerne er malet orange, med sorte ringe hver 5. meter, så man kan se dem og længden på dem fra luften
        const st = r.len / E,
          br = Math.max(1, Math.round(0.35 / st)),
          hver = Math.max(br * 3, Math.round(5 / st));
        for (let i = 0; i < E; i += hver) {
          const a = Math.min(E, i + br),
            b = Math.min(E, i + hver);
          roer(i, a, r.hw * 1.012, 20, geoP);
          if (b > a) roer(a, b, r.hw, 20, geoS);
        }
      } else roer(0, E, r.hw, 18, geoS);
      const n = Math.max(2, Math.round(r.len / 3));
      for (let i = 0; i <= n; i++) {
        const c = P[Math.min(P.length - 1, Math.round((i / n) * (P.length - 1)))];
        post(c, 0.07, 0.07, geoP);
        const y0 = T.height(c.x, c.z, true);
        const g = new BoxGeometry(0.5, 0.05, 0.12).toNonIndexed();
        g.deleteAttribute('uv');
        g.translate(c.x, y0 + 0.02, c.z);
        geoP.push(g);
      }
      // malede bånd
    } else {
      const w = r.hw;
      sweep(
        [
          [-w + 0.03, -0.004],
          [w - 0.03, -0.004],
          [w - 0.03, -0.16],
          [-w + 0.03, -0.16],
        ].reverse(),
        geoP,
      );
      for (const s of [-1, 1])
        sweep(
          [
            [s * w - 0.028, 0],
            [s * w + 0.0, 0],
            [s * w + 0.0, -0.05],
            [s * w - 0.028, -0.05],
          ]
            .map(([a, b]) => [s > 0 ? a : a + 0.028, b])
            .reverse(),
          geoS,
        );
      const n = Math.max(2, Math.round(r.len / 2.2));
      for (let i = 0; i <= n; i++)
        post(P[Math.min(P.length - 1, Math.round((i / n) * (P.length - 1)))], r.hw * 1.5, 0.09, geoP);
    }
    const bue = r.o.shape === 'rainbow' && r.o.v; // parkens store regnbue er helt sort
    const lang = r.o.shape === 'long';
    if (bue || lang) this.mSort ??= coat(0x090a0c, 0.35);
    if (lang) this.mOrange ??= coat(0xff4412, 0.2);
    for (const [l, m] of [
      [geoS, bue ? this.mSort : lang ? this.mOrange : steel],
      [geoP, bue || lang ? this.mSort : col],
    ]) {
      if (!l.length) continue;
      const o = new Mesh(mergeGeometries(l), m);
      o.castShadow = o.receiveShadow = true;
      this.course.add(o);
    }
  }

  // ------------------------------------------------------------------ skov
  #trees() {
    const T = this.terrain;
    this.trees = T.trees.map((t) => [t.x, T.base(t.x, t.s) + T.powder(t.x, -t.s) * 0.5 - 0.15, -t.s, t.h, t.rot, t.kind]);
    // the forest goes on up the sides of the valley
    const rng = mulberry(4242),
      n = this.noise,
      L = (this.forest = []);
    for (let i = 0; i < 26000 && L.length < 3500; i++) {
      const a = rng() * 6.283,
        R = 175 + rng() ** 1.4 * 760,
        x = Math.sin(a) * R,
        z = -(T.len - 20) / 2 + (Math.cos(a) * R * 1.45 * T.len) / 540;
      if (Math.abs(x) < 172 && z > -(T.len + 75) && z < 45) continue;
      const y = this.farY(x, z),
        sl = Math.abs(this.farY(x + 6, z) - y) + Math.abs(this.farY(x, z + 6) - y);
      if (sl > 6.5 || y > 175) continue;
      if (n(x * 0.008, z * 0.008) * 0.7 + n(x * 0.03, z * 0.03) * 0.4 + 0.42 < rng() * 0.8) continue;
      L.push([x, y - 0.8, z, 8 + rng() * 8, rng() * 6, Math.floor(rng() * 3)]);
    }
  }

  // ------------------------------------------------------------------ hegn, flag, skilte, lamper
  #props() {
    const T = this.terrain,
      G = new Group(),
      dark = (this.mDark ??= coat(0x15181c, 0.1)),
      or = (this.mOr ??= coat(0xff5a1f, 0.1)),
      wood = (this.mWood ??= coat(0x5a4030, 0.1));
    // pistepæle
    const pole = new CylinderGeometry(0.02, 0.02, 1.7, 6).translate(0, 0.85, 0),
      top = new CylinderGeometry(0.028, 0.028, 0.35, 6).translate(0, 1.55, 0),
      P = [];
    for (let s = 6; s < T.len - 40; s += 14) for (const d of [-1, 1]) P.push([d * (T.half + 0.6), s]);
    const a = new InstancedMesh(pole, dark, P.length),
      b = new InstancedMesh(top, or, P.length),
      M = new Matrix4();
    P.forEach(([x, s], i) => {
      M.makeTranslation(x, T.base(x, s), -s);
      a.setMatrixAt(i, M);
      b.setMatrixAt(i, M);
    });
    a.castShadow = b.castShadow = true;
    G.add(a, b);
    // start: rampe af træ og portal
    const sp = T.map.spawns[0],
      tops = T.map.spawns.filter((q) => q.s < sp.s + 12 && Math.abs(q.x - sp.x) < 16).map((q) => q.x),
      gx = (Math.min(...tops) + Math.max(...tops)) / 2,
      gw = (Math.max(...tops) - Math.min(...tops)) / 2 + 4.6,
      y = T.base(gx, sp.s - 3),
      gate = new Group();
    for (const d of [-1, 1]) {
      const l = new Mesh(new BoxGeometry(0.24, 5.4, 0.24), wood);
      l.position.set(d * gw, 2.7, 0);
      l.castShadow = true;
      gate.add(l);
    }
    const skilt = this.#signMat(T.map.name ?? 'Ski park', (gw * 2 + 0.6) / 1.5),
      sign = new Mesh(new BoxGeometry(gw * 2 + 0.6, 1.5, 0.16), [wood, wood, wood, wood, skilt, skilt]);
    sign.position.y = 5.2;
    sign.castShadow = true;
    gate.add(sign);
    // krabben sidder oven på portalen med benene ned over skiltet. Den er skåret ud i to plader, så den vender rigtigt fra begge sider
    for (const d of [-1, 1]) {
      const k = new Mesh(new PlaneGeometry(4.2, 4.2), this.#krabbeMat());
      k.position.set(0, 7.42, d * 0.1);
      if (d < 0) k.rotation.y = Math.PI;
      k.castShadow = true;
      gate.add(k);
    }
    gate.position.set(gx, y, -(sp.s - 3.5));
    G.add(gate);
    // skilift langs højre side
    const lx = T.half + 21,
      tw = [];
    for (let s = -20; s < T.len; s += 62) tw.push([lx, T.base(lx, s) + 0.4, -s]);
    const lift = [];
    for (const [x, y2, z] of tw) {
      const c = new CylinderGeometry(0.17, 0.26, 10.5, 10).translate(x, y2 + 5, z),
        t = new BoxGeometry(5.2, 0.26, 0.3).translate(x, y2 + 10.2, z);
      lift.push(c, t);
    }
    for (let i = 0; i < tw.length - 1; i++)
      for (const o of [-2.4, 2.4]) {
        const A = V(tw[i][0] + o, tw[i][1] + 10.4, tw[i][2]),
          C = V(tw[i + 1][0] + o, tw[i + 1][1] + 10.4, tw[i + 1][2]),
          l = A.distanceTo(C),
          g = new CylinderGeometry(0.022, 0.022, l, 5);
        g.applyQuaternion(new Quaternion().setFromUnitVectors(V(0, 1, 0), C.clone().sub(A).normalize()));
        g.translate((A.x + C.x) / 2, (A.y + C.y) / 2, (A.z + C.z) / 2);
        lift.push(g);
      }
    const lm = new Mesh(mergeGeometries(lift), dark);
    lm.castShadow = true;
    G.add(lm);
    // stole
    const seat = mergeGeometries([
      new BoxGeometry(1.9, 0.09, 0.5).translate(0, -2.5, 0),
      new BoxGeometry(1.9, 0.55, 0.07).translate(0, -2.2, 0.26),
      new BoxGeometry(0.06, 2.3, 0.06).translate(0, -1.15, 0.3),
      new BoxGeometry(1.9, 0.05, 0.05).translate(0, -2.05, -0.3),
    ]);
    this.seat = seat;
    this.liftLine = tw;
    // projektører til natkørsel
    this.lamps = new Group();
    const lampM = stuff('solid', { color: 0x2a2f36, gloss: 0.1, glow: 1 });
    for (const { x, s, d } of T.masts) {
      const y3 = T.base(x, s),
        m1 = new Mesh(new CylinderGeometry(0.07, 0.11, 9, 8), dark);
      m1.position.set(x, y3 + 4.5, -s);
      m1.castShadow = true;
      const m2 = new Mesh(new BoxGeometry(1.2, 0.4, 0.2), lampM);
      m2.position.set(x, y3 + 9, -s);
      m2.rotation.y = d * 0.7;
      this.lamps.add(m1, m2);
    }

    G.add(this.lamps);
    this.course.add(G);
    this.props = G;
  }

  #signMat() {
    return stuff('picture', { name: 'sign' });
  }
  #krabbeMat() {
    return stuff('picture', { name: 'crab' });
  }

  // ------------------------------------------------------------------ bjerge
  #far() {
    const T = this.terrain,
      n = makeNoise(77),
      rings = 90,
      sec = 220,
      len = T.len, // landskabet følger banens længde. Tallene herunder er fundet til 540 m
      cz = -(len - 20) / 2,
      ned = T.spande ? 16 : 0, // en park med terrasser svinger mere omkring bakken, så dér ligger det grove net længere nede
      p = new Float32Array(rings * sec * 3),
      ridged = (x, z) => {
        let a = 1,
          s = 0,
          f = 1,
          w = 1;
        for (let i = 0; i < 5; i++) {
          let v = 1 - Math.abs(n(x * f + i * 13.7, z * f - i * 7.1));
          v *= v * w;
          w = clamp(v * 1.7, 0, 1);
          s += v * a;
          a *= 0.5;
          f *= 2.07;
        }
        return s / 1.6;
      };
    const yEnd = T.base(0, len);
    const farY = (this.farY = (x, z) => {
      const s = -z,
        R = Math.hypot(x, z - cz),
        ex = Math.max(0, Math.abs(x) - 165),
        es = Math.max(0, s - len - 70, -s - 40),
        d = Math.hypot(ex, es),
        inner = T.base(clamp(x, -400, 400), clamp(s, -110, 900)) + T.powder(clamp(x, -400, 400), z),
        open = clamp((s - len + 240) / Math.max(1, R), 0, 1), // udsigten ned i dalen holdes fri
        amp =
          smooth(60, 2600, d) *
          lerp(1250, 620, smooth(0.35, 0.95, open)) *
          lerp(1, smooth(1800, 5200, R), smooth(0.4, 0.9, open)),
        base = lerp(
          inner,
          lerp(260, yEnd - 260, smooth(0.0, 0.75, open)) * smooth(0, 1400, d) + inner * (1 - smooth(0, 1400, d)),
          smooth(0, 500, d),
        );
      if (d < 1) return inner - 5 - ned;
      return (
        base +
        amp * (ridged(x / 2100, z / 2100) * 1.05 - 0.28) +
        smooth(40, 400, d) * n(x / 160, z / 160) * 16 -
        5 * (1 - smooth(0, 40, d)) -
        ned * (1 - smooth(0, 90, d))
      );
    });
    for (let r = 0; r < rings; r++)
      for (let a = 0; a < sec; a++) {
        const R = 90 * (9000 / 90) ** (r / (rings - 1)),
          an = (a / sec) * Math.PI * 2,
          i = (r * sec + a) * 3;
        p[i] = Math.sin(an) * R;
        p[i + 2] = cz + Math.cos(an) * R;
        p[i + 1] = farY(p[i], p[i + 2]);
      }
    const idx = [];
    for (let r = 0; r < rings - 1; r++)
      for (let a = 0; a < sec; a++) {
        const b = (a + 1) % sec,
          q = r * sec;
        idx.push(q + a, q + sec + a, q + b, q + b, q + sec + a, q + sec + b);
      }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(p, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new Mesh(g, this.mFar);
    m.frustumCulled = false;
    this.course.add(m);
  }

}
const _t = V(0, 0, 0),
  _r = V(0, 0, 0),
  _u = V(0, 0, 0),
  _m = new Matrix4();

function mulberry(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

