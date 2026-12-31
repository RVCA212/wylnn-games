import { Quaternion, Vector3 } from 'three';
import { LAYER } from './physics.js';
import { AX, AY, DEG, clamp, damp, lerp, qAxis, smooth } from './math.js';
import { NPART, PART, PoseSolver, makeSkeleton } from './pose.js';
import { grabPose, grabShape } from './reach.js';

const V = (x, y, z) => new Vector3(x, y, z);

/**
 * Rytteren: 14 kropsdele + skiens/brættets segmenter som stive kroppe i physics.js, holdt sammen af led med motorer.
 * Klassen ejer kroppe, led og kontaktkræfter mod sne og rails. Hvad den *vil*, bestemmes i controller.js.
 */
export class Rider {
  constructor(phys, terrain, cfg) {
    this.phys = phys;
    this.terrain = terrain;
    this.build(cfg);
  }

  build(cfg) {
    const { phys } = this;
    phys.clear();
    this.cfg = cfg;
    this.gear = cfg.gear;
    const board = cfg.gear === 'board';
    const sk = (this.sk = makeSkeleton(cfg.body)),
      stance = cfg.stance[cfg.gear],
      shape = (this.shape = cfg.shape);
    this.pose = new PoseSolver(sk);
    this.bodies = [];
    this.joints = {};
    this.mass = [];
    const f = sk.fat;
    // Filter: naboer støder ikke sammen. Lår/lår og skinneben/skinneben gør, så benene ikke går gennem hinanden.
    for (const [a, b] of [
      ['thighL', 'thighR'],
      ['shinL', 'shinR'],
      ['armLL', 'pelvis'],
      ['armLR', 'pelvis'],
      ['armLL', 'chest'],
      ['armLR', 'chest'],
      ['armLL', 'head'],
      ['armLR', 'head'],
    ])
      phys.collide(PART[a], PART[b]);
    const shapes = [
      phys.box(0.135 * f, 0.085, 0.09 * f, 0.05),
      phys.box(0.125 * f, 0.09, 0.085 * f, 0.05),
      phys.box(0.155 * f, 0.135, 0.1 * f, 0.06),
      phys.sphere(0.115),
      ...[0, 1].flatMap(() => [
        phys.capsule(sk.upper / 2 - 0.045, 0.046 * f),
        phys.capsule(sk.fore / 2 + 0.01, 0.04 * f),
      ]),
      ...[0, 1].flatMap(() => [
        phys.capsule(sk.thigh / 2 - 0.07, 0.074 * f),
        phys.capsule(sk.shin / 2 - 0.05, 0.052 * f),
        phys.box(0.052, 0.075, 0.15, 0.02),
      ]),
    ];
    for (let i = 0; i < NPART; i++)
      this.#add(shapes[i], sk.mass[i], i === 10 || i === 13 ? LAYER.SKI : LAYER.BODY, i, i === 3 ? 0.2 : 0.3);

    // --- Led ---
    const o = sk.off,
      B = this.bodies,
      J2 = this.joints;
    const st = (name, a, b, p1, p2, lim, k, d, max, kt, dt, maxT, flex = 0, abd = 0) => {
      // Ledgrænserne er centreret om (flex, abd) i krop a's ramme.
      const q = qAxis(AX, flex * DEG).premultiply(qAxis(V(0, 0, 1), abd * DEG));
      const c = phys.ball(B[a].i, B[b].i, p1, p2, q, lim[0] * DEG, lim[1] * DEG, lim[2] * DEG);
      J2[name] = {
        c,
        a,
        b,
        type: 'st',
        k,
        d,
        max,
        kt,
        dt,
        maxT,
        sw: c.swing,
        tw: c.twist,
        scale: -1,
      };
    };
    const hi = (name, a, b, p1, p2, min, max, k, d, T) => {
      const c = phys.hinge(a, b, p1, p2, min, max);
      J2[name] = { c, a, b, type: 'hinge', k, d, max: T, ms: c.motor, scale: -1 };
    };
    st('spine1', 0, 1, o.pelvisToSpine, o.abdBottom, [38, 26, 44], 2600, 88, 520, 760, 24, 230, 8);
    st('spine2', 1, 2, o.abdTop, o.chestBottom, [38, 26, 44], 2600, 88, 520, 760, 24, 230, 8);
    st('neck', 2, 3, o.chestNeck, o.headBottom, [55, 38, 80], 70, 3.2, 45, 45, 2, 30);
    const soft = board;
    for (let i = 0; i < 2; i++) {
      const s = i ? 'R' : 'L',
        sg = i ? 1 : -1,
        a = 4 + i * 2,
        l = 8 + i * 3;
      st('shoulder' + s, 2, a, o.shoulder[i], o.upTop, [120, 110, 100], 170, 9, 110, 90, 4, 60, 30, 40 * sg);
      hi('elbow' + s, a, a + 1, o.upBot, o.foreTop, 0.02, 2.55, 110, 4.5, 75);
      st('hip' + s, 0, l, o.hip[i], o.thTop, [82, 50, 52], 1300, 60, 380, 520, 18, 170, 52, 6 * sg);
      hi('knee' + s, l, l + 1, o.thBot, o.shTop, -2.6, -0.02, 1500, 62, 420);
      // Støvlen er krop 2: skaftet hælder fremad => støvlen drejer +X i forhold til skinnebenet.
      st(
        'ankle' + s,
        l + 1,
        l + 2,
        o.shBot,
        o.bootAnkle,
        soft ? [30, 26, 24] : [20, 11, 8],
        soft ? 480 : 900,
        soft ? 16 : 26,
        240,
        600,
        12,
        220,
        soft ? 10 : 12,
      );
    }

    // --- Ski / bræt ---
    this.skis = [];
    this.contacts = [];
    const frac = board ? [0.17, 0.21, 0.24, 0.21, 0.17] : [0.16, 0.2, 0.28, 0.2, 0.16];
    this.stance = stance;
    this.sidecut = Math.max(0.02, ((shape.tip + shape.tail) / 2 - shape.waist) / (0.42 * shape.length) ** 2); // 1/radius
    const N = board ? 1 : 2,
      L = shape.length;
    this.boardYaw = board ? (stance.goofy ? -90 : 90) * DEG : 0; // brættets front i forhold til rytterens næse
    for (let i = 0; i < N; i++) {
      const first = this.bodies.length,
        segs = [];
      let z = L / 2;
      const zt = 0.42 * L; // z = hale (+) mod snude (-)
      for (let j = 0; j < 5; j++) {
        const len = frac[j] * L,
          zc = z - len / 2;
        z -= len;
        const w = this.#width(shape, zc, zt),
          m = shape.mass * frac[j] * (j === 2 && !board ? 1.25 : 0.95);
        const idx = this.#add(
          phys.box(w, 0.012, len / 2, 0.004),
          m,
          LAYER.SKI,
          NPART + i * 5 + j,
          0.05,
          board ? 1 : 1.6,
        );
        segs.push({ idx, zc, len, w });
      }
      const ski = {
        i,
        first,
        segs,
        L,
        zt,
        hinges: [],
        fixed: [],
        released: false,
        load: 0,
        edge: 0,
        kant: 0,
        slip: 0,
        mid: segs[2].idx,
        onRail: 0,
      };
      // En blød parkski: vægten på snuden skal bøje den, så man kan se det. Hårdere ski er kun til at måle.
      const EI = (board ? 330 : 370) * Math.max(0.12, shape.flex * (this.bloed = board ? 1 : 0.35)),
        rock = shape.rocker * DEG;
      for (let j = 0; j < 4; j++) {
        const a = segs[j],
          b = segs[j + 1],
          zj = a.zc - a.len / 2,
          inner = j === 1 || j === 2;
        // +X-rotation af det forreste segment løfter snuden; halen løftes ved at midten drejer modsat i forhold til halen.
        const stop = board ? 1.1 : (inner ? 0.4 : 0.24) * shape.flex ** -0.35; // så langt bøjer den blødt. Derefter bliver den stivere, som en rigtig ski, der er bøjet helt ud
        const c = j < 2
            ? phys.hinge(b.idx, a.idx, V(0, 0, zj - b.zc), V(0, 0, zj - a.zc), -stop, stop) // the tail hangs on the middle
            : phys.hinge(a.idx, b.idx, V(0, 0, zj - a.zc), V(0, 0, zj - b.zc), -stop, stop);
        const k = (EI * (inner ? 1 : 0.34)) / (0.5 * (a.len + b.len)),
          rest = (inner ? -0.004 : rock) * 1;
        const hj = {
          c,
          k,
          d: inner ? 5 : 2.2,
          ms: c.motor,
          rest,
          stop: board ? 0 : k * 4,
        };
        c.goal = j < 2 ? -hj.rest : hj.rest;
        ski.hinges.push(hj);
      }
      this.#contactPoints(ski, shape, zt, board);
      this.skis.push(ski);
    }
    this.#bindings(board, stance);

    // --- Tilstand: de samme tal, som fysikken regner på ---
    phys.build();
    const n2 = this.bodies.length;
    this.n = n2;
    this.pos = phys.pos;
    this.rot = phys.rot;
    this.vel = phys.vel;
    this.ang = phys.ang;
    this.R = phys.R;
    this.F = new Float64Array(n2 * 3);
    this.T = new Float64Array(n2 * 3);
    this.total = this.mass.reduce((a, b) => a + b, 0);
    this.isFoot = this.bodies.map((_, i) => i >= NPART || i === 10 || i === 13);
    this.com = V(0, 0, 0);
    this.vcom = V(0, 0, 0);
    this.L = V(0, 0, 0);
    this.I = new Float64Array(9);
    this.wb = V(0, 0, 0);
    this.Fc = V(0, 0, 0);
    this.Mc = V(0, 0, 0);
    this.Iu = new Float64Array(9);
    this.Fn = 0;
    this.railN = 0;
    this.railRef = null;
    this.ben = [9, 12].map((krop) => ({ krop, t: 0, fri: false }));
    this.feet = V(0, 0, 0);
    this.vfeet = V(0, 0, 0);
    this.maxHit = 0;
    this.grab = [null, null];
    this.grabCache = {};
    this.grabOut = [null, null];
    this.inertiK =
      (this.sk.mass.reduce((q, m) => q + m) / 75) * this.sk.k * this.sk.k * (this.gear === 'board' ? 1.15 : 1); // kroppens størrelse i forhold til en på 75 kg
    this.kWant = 0; // ønsket krumning af sporet, 1/m
    this.tone = 1;
    this.glat = 0; // 1 = balancehjælpen er et rent moment uden skub (se butter.js)
    this.ende = 0; // 1 = skien står på sin bøjede ende
    this.tmpS = {};
  }

  #width(s, z, zt) {
    const t = Math.min(1.15, Math.abs(z) / zt);
    return (s.waist + ((z < 0 ? s.tip : s.tail) - s.waist) * t * t) / 2;
  }

  #add(shape, mass, layer, sub, friction, inertia = 1) {
    const b = this.phys.dynamic(shape, mass, { layer, friction, inertia, minI: layer === LAYER.SKI ? 0.005 : 0 });
    this.bodies.push(b);
    this.mass.push(mass);
    return this.bodies.length - 1;
  }

  #contactPoints(ski, shape, zt, board) {
    const hard = 1;
    for (let j = 0; j < 5; j++) {
      const sg = ski.segs[j],
        outer = j === 0 || j === 4,
        mid = j === 2;
      const off = outer ? (j === 0 ? [0.12, -0.32] : [0.32, -0.12]) : [0.27, -0.27];
      for (const f of off)
        for (const side of [-1, 1]) {
          const lz = f * sg.len,
            z = sg.zc + lz,
            w = this.#width(shape, z, zt),
            ws = (z < 0 ? shape.tip : shape.tail) - shape.waist,
            slope = (ws / (zt * zt)) * z; // d(halv bredde)/dz
          this.contacts.push({
            ski: ski.i,
            seg: sg.idx,
            j,
            x: side * w,
            y: -0.012,
            z: lz,
            zs: z,
            sl: side * -slope, // kantens hældning i forhold til skiens længde (indsvinget)
            side,
            k: (mid ? 7200 : outer ? 2600 : 4300) * hard,
            c: mid ? 95 : outer ? 17 : 26,
            m: board ? 0.3 : 0.24,
            b: 0,
            N: 0,
            d: 0,
            slip: 0,
            skip: 0,
            px: 0,
            py: 0,
            pz: 0,
            pw: 0,
          });
        }
      if (outer) {
        const tipZ = (j === 0 ? 0.48 : -0.48) * sg.len;
        for (const side of [-1, 1])
          this.contacts.push({
            ski: ski.i,
            seg: sg.idx,
            j,
            x: side * sg.w * 0.55,
            y: 0.045,
            z: tipZ,
            zs: sg.zc + tipZ,
            sl: 0,
            side,
            k: 2600,
            c: 14,
            m: 0.2,
            b: 0,
            N: 0,
            d: 0,
            slip: 0,
            skip: 0,
            px: 0,
            py: 0,
            pz: 0,
            pw: 0,
            tip: true,
          });
      }
    }
  }

  /** Spænder støvlerne fast. Udløses ved hårde styrt. */
  #bindings(board, stance) {
    this.footLocal = [];
    // the ski hangs on the boot
    const fix = (ski, seg, boot, p1) => {
      ski.fixed.push({ c: this.phys.fixed(boot, seg, V(0, -0.105, 0), p1), on: true, boot, seg });
    };
    if (board) throw new Error('The snowboard needs a loop in the tree, which physics.js does not have');
    if (!board)
      for (let i = 0; i < 2; i++) {
        const s = this.skis[i];
        fix(s, s.segs[2].idx, 10 + i * 3, V(0, -0.012, 0));
        this.footLocal.push({ x: ((i ? 1 : -1) * stance.width) / 2, yaw: 0 });
      }
    else {
      const s = this.skis[0],
        gf = stance.goofy;
      for (let i = 0; i < 2; i++) {
        const front = (i === 0) !== !!gf,
          zb = ((front ? -1 : 1) * stance.width) / 2 + (stance.setback || 0),
          sg = s.segs[front ? 3 : 1],
          bind = (front ? stance.front : stance.back) * DEG * (gf ? -1 : 1);
        fix(s, sg.idx, 10 + i * 3, V(0, -0.012, zb - sg.zc), bind - this.boardYaw);
        this.footLocal.push({ x: ((i ? 1 : -1) * stance.width) / 2, yaw: bind });
      }
    }
  }

  // ------------------------------------------------------------------ tilstand
  read() {
    const { pos, vel, mass } = this;
    let cx = 0,
      cy = 0,
      cz = 0,
      vx = 0,
      vy = 0,
      vz = 0,
      M = 0;
    for (let i = 0; i < this.n; i++) {
      if (!this.#attached(i)) continue;
      const a = i * 3,
        k = mass[i];
      M += k;
      cx += pos[a] * k;
      cy += pos[a + 1] * k;
      cz += pos[a + 2] * k;
      vx += vel[a] * k;
      vy += vel[a + 1] * k;
      vz += vel[a + 2] * k;
    }
    this.totalNow = M;
    this.com.set(cx / M, cy / M, cz / M);
    this.vcom.set(vx / M, vy / M, vz / M);
    this.feet.set((pos[30] + pos[39]) / 2, (pos[31] + pos[40]) / 2, (pos[32] + pos[41]) / 2);
    this.vfeet.set((vel[30] + vel[39]) / 2, (vel[31] + vel[40]) / 2, (vel[32] + vel[41]) / 2);
  }
  #attached(i) {
    return i < NPART || !this.skis[i < NPART + 5 ? 0 : 1].released;
  }

  /** Samlet impulsmoment, inertitensor og middelvinkelhastighed om tyngdepunktet. */
  momentum() {
    const { pos, vel, ang, mass, com, vcom } = this,
      { Iw } = this.phys;
    let lx = 0,
      ly = 0,
      lz = 0;
    const I = this.I.fill(0),
      U = this.Iu.fill(0);
    for (let i = 0; i < this.n; i++) {
      if (!this.#attached(i)) continue;
      const a = i * 3,
        k = mass[i],
        rx = pos[a] - com.x,
        ry = pos[a + 1] - com.y,
        rz = pos[a + 2] - com.z,
        vx = vel[a] - vcom.x,
        vy = vel[a + 1] - vcom.y,
        vz = vel[a + 2] - vcom.z;
      const q = i * 6,
        xx = Iw[q],
        xy = Iw[q + 1],
        xz = Iw[q + 2],
        yy = Iw[q + 3],
        yz = Iw[q + 4],
        zz = Iw[q + 5];
      const wx = ang[a],
        wy = ang[a + 1],
        wz = ang[a + 2];
      lx += k * (ry * vz - rz * vy) + xx * wx + xy * wy + xz * wz;
      ly += k * (rz * vx - rx * vz) + xy * wx + yy * wy + yz * wz;
      lz += k * (rx * vy - ry * vx) + xz * wx + yz * wy + zz * wz;
      I[0] += xx + k * (ry * ry + rz * rz);
      I[1] += xy - k * rx * ry;
      I[2] += xz - k * rx * rz;
      I[4] += yy + k * (rx * rx + rz * rz);
      I[5] += yz - k * ry * rz;
      I[8] += zz + k * (rx * rx + ry * ry);
      if (!this.isFoot[i]) {
        U[0] += xx + k * (ry * ry + rz * rz);
        U[1] += xy - k * rx * ry;
        U[2] += xz - k * rx * rz;
        U[4] += yy + k * (rx * rx + rz * rz);
        U[5] += yz - k * ry * rz;
        U[8] += zz + k * (rx * rx + ry * ry);
      }
    }
    I[3] = I[1];
    I[6] = I[2];
    I[7] = I[5];
    U[3] = U[1];
    U[6] = U[2];
    U[7] = U[5];
    this.L.set(lx, ly, lz);
    solve3(I, this.L, this.wb);
    return this;
  }

  axis(i, c, out) {
    const m = i * 9 + c,
      R = this.R;
    return out.set(R[m], R[m + 3], R[m + 6]);
  }
  point(i, l, out) {
    const m = i * 9,
      R = this.R,
      a = i * 3;
    return out.set(
      this.pos[a] + R[m] * l.x + R[m + 1] * l.y + R[m + 2] * l.z,
      this.pos[a + 1] + R[m + 3] * l.x + R[m + 4] * l.y + R[m + 5] * l.z,
      this.pos[a + 2] + R[m + 6] * l.x + R[m + 7] * l.y + R[m + 8] * l.z,
    );
  }
  local(i, w, out) {
    const m = i * 9,
      R = this.R,
      a = i * 3,
      x = w.x - this.pos[a],
      y = w.y - this.pos[a + 1],
      z = w.z - this.pos[a + 2];
    return out.set(
      R[m] * x + R[m + 3] * y + R[m + 6] * z,
      R[m + 1] * x + R[m + 4] * y + R[m + 7] * z,
      R[m + 2] * x + R[m + 5] * y + R[m + 8] * z,
    );
  }
  quat(i, out) {
    const e = i * 4,
      r = this.rot;
    return out.set(r[e], r[e + 1], r[e + 2], r[e + 3]);
  }
  /** Skiens fremretning (snude) i verden. */
  skiDir(s, out) {
    return this.axis(this.skis[s].mid, 2, out).negate();
  }
  skiUp(s, out) {
    return this.axis(this.skis[s].mid, 1, out);
  }

  // ------------------------------------------------------------------ kræfter
  /** Sne- og rail-kontakt for alle ski. Skriver kræfter til physics.js og kontaktdata til grafik og lyd. */
  contactForces(dt, tw) {
    const { contacts, pos, vel, ang, R, F, T, terrain, tmpS: S } = this;
    F.fill(0);
    T.fill(0);
    let fx = 0,
      fy = 0,
      fz = 0,
      sumN = 0,
      rail = 0;
    for (const s of this.skis) {
      s.load = 0;
      s.slip = 0;
      s.lat = 0;
      s.rail = 0;
      s.powder = 0;
      const m = s.mid * 3;
      s.high = pos[m + 1] - terrain.height(pos[m], pos[m + 2]);
      // Skien drejer af to grunde: indsvinget og den bue, den bøjes i under tryk, når den står på kant. Mål bøjningen, og lad resten af svinget komme fra indsvinget.
      const M = s.mid * 9,
        a = s.segs[1].idx * 9,
        b = s.segs[3].idx * 9,
        up = (q) => -(R[q + 2] * R[M + 1] + R[q + 5] * R[M + 4] + R[q + 8] * R[M + 7]),
        bend = Math.asin(clamp(up(b), -1, 1)) - Math.asin(clamp(up(a), -1, 1));
      s.bend = bend / (s.segs[1].zc - s.segs[3].zc);
      s.cv = clamp((this.kWant - Math.max(0, s.bend) * s.edge) / this.sidecut, -1.2, 1.7);
      // Har skien ligget på kant et stykke tid? 0-1 fra 5 til 14 grader. Den vokser langsomt (2 pr. sekund) og slipper med det samme.
      // Vokser den hurtigt, skifter skien mellem hård og blød i takt med hurtige kantskift, og det pumper ham op, til han vælter (vrik.mjs: 5 af 18 mod 12 ved et skift hvert 0,6 s).
      const kant = smooth(0.08, 0.25, s.edge);
      s.kant = damp(s.kant, kant, kant > s.kant ? 2 : 20, dt);
      s.edge = 0;
    }
    const eg = tw.edgeGrip,
      inv = 1 / dt;
    for (let ci = 0; ci < contacts.length; ci++) {
      const c = contacts[ci],
        ski = this.skis[c.ski];
      c.N = 0;
      c.pw = 0;
      // `skip`: how many steps this point surely stays clear of the snow
      if (ski.high > 2.2 || c.skip > 0) {
        c.b = 0;
        c.slip = 0;
        if (c.skip > 0) c.skip--;
        continue;
      }
      const i = c.seg,
        a = i * 3,
        m = i * 9,
        rx = R[m] * c.x + R[m + 1] * c.y + R[m + 2] * c.z,
        ry = R[m + 3] * c.x + R[m + 4] * c.y + R[m + 5] * c.z,
        rz = R[m + 6] * c.x + R[m + 7] * c.y + R[m + 8] * c.z;
      const px = pos[a] + rx,
        py = pos[a + 1] + ry,
        pz = pos[a + 2] + rz;
      c.px = px;
      c.py = py;
      c.pz = pz;
      terrain.sample(px, pz, S);
      const { nx, ny, nz } = S,
        dep = (S.h - py) * ny,
        pow = Math.abs(px) > terrain.half + 1 && !S.k ? terrain.powder(px, pz) : 0;
      if (dep <= 0 && dep + pow <= 0) {
        const gap = -dep - pow;
        if (gap > 0.16) c.skip = Math.min(12, Math.floor(gap / 0.08) - 1);
        c.b = 0;
        c.slip = 0;
        continue;
      }
      const wx = ang[a],
        wy = ang[a + 1],
        wz = ang[a + 2],
        vx = vel[a] + wy * rz - wz * ry,
        vy = vel[a + 1] + wz * rx - wx * rz,
        vz = vel[a + 2] + wx * ry - wy * rx,
        vn = vx * nx + vy * ny + vz * nz;
      // kantens retning i sneens plan
      const cs = c.sl * ski.cv,
        cz = -1 / Math.sqrt(1 + cs * cs),
        cx = -cs * cz;
      let tx = R[m] * cx + R[m + 2] * cz,
        ty = R[m + 3] * cx + R[m + 5] * cz,
        tz = R[m + 6] * cx + R[m + 8] * cz;
      const tn = tx * nx + ty * ny + tz * nz;
      tx -= tn * nx;
      ty -= tn * ny;
      tz -= tn * nz;
      const tl = 1 / Math.max(1e-6, Math.sqrt(tx * tx + ty * ty + tz * tz));
      tx *= tl;
      ty *= tl;
      tz *= tl;
      const bx = ty * nz - tz * ny,
        by = tz * nx - tx * nz,
        bz = tx * ny - ty * nx,
        vl = vx * tx + vy * ty + vz * tz,
        vs = vx * bx + vy * by + vz * bz;
      let N = 0,
        fl = 0,
        fb = 0;
      if (dep > 0) {
        const d = Math.min(dep, 0.16);
        N = Math.max(0, c.k * tw.snowHard * d * (1 + d * 14) - c.c * vn);
        if (N > 6000) N = 6000;
        const e = Math.abs(R[m + 1] * bx + R[m + 4] * by + R[m + 7] * bz);
        if (e > ski.edge) ski.edge = e;
        const sl = Math.exp(-Math.abs(vs) * 0.45),
          hold = (0.42 + 1.48 * smooth(0.05, 0.3, e)) * (1 - 0.65 * this.ende), // i en butter ligger skiens ende fladt og bøjet på sneen, så kanterne har næsten intet hold
          skid = 0.13 + 0.72 * smooth(0.06, 0.62, e),
          mu = (skid + (hold - skid) * sl) * eg,
          cap = mu * N + 2; // kanten holder, når den skærer; skrider skien, skraber den kun
        // Børstemodel: kanten følger sit eget spor (relaksationslængde 1,1 m) og slipper, når grebet er brugt op.
        const kb = c.m * 0.16 * inv * inv,
          cb = c.m * 0.3 * inv;
        c.b += (vs - (c.b * Math.abs(vl)) / 0.8) * dt;
        let f = kb * c.b + cb * vs;
        if (f > cap) {
          f = cap;
          c.b = Math.min(c.b, cap / kb);
        } else if (f < -cap) {
          f = -cap;
          c.b = Math.max(c.b, -cap / kb);
        }
        fb = -f;
        const cl = clamp(vl / 0.25, -1, 1);
        fl =
          -cl * Math.min(tw.glide * N + (c.tip ? 0.3 * N : 0), c.m * Math.abs(vl) * inv * 0.5) -
          Math.abs(fb) * 0.05 * cl;
        c.slip = Math.abs(f) >= cap * 0.999 ? Math.abs(vs) : 0;
      } else {
        c.b *= 0.8;
        c.slip = 0;
      }
      if (pow > 0) {
        const dp = Math.min(dep + pow, pow + 0.05),
          v2 = vl * vl + vs * vs * 0.6;
        let up = dp * (75 + 1.35 * v2) - 16 * vn * Math.min(1, dp * 12);
        if (up < 0) up = 0;
        N += up;
        const dr = dp * tw.powderDrag;
        fl -= clamp(vl * (3.2 + 0.15 * Math.abs(vl)) * dr, -60, 60);
        fb -= clamp(vs * (150 + 20 * Math.abs(vs)) * dr, -170, 170);
        c.pw = dp;
        c.slip = Math.max(c.slip, Math.abs(vs) * 0.6);
        ski.powder = Math.max(ski.powder, dp);
      }
      c.N = N;
      c.d = dep;
      const gx = N * nx + fl * tx + fb * bx,
        gy = N * ny + fl * ty + fb * by,
        gz = N * nz + fl * tz + fb * bz;
      F[a] += gx;
      F[a + 1] += gy;
      F[a + 2] += gz;
      T[a] += ry * gz - rz * gy;
      T[a + 1] += rz * gx - rx * gz;
      T[a + 2] += rx * gy - ry * gx;
      if (!ski.released) {
        fx += gx;
        fy += gy;
        fz += gz;
        sumN += N;
      }
      ski.load += N;
      ski.slip = Math.max(ski.slip, c.slip * Math.min(1, N / 40));
      ski.lat += Math.abs(fb);
    }
    if (terrain.rails.length) {
      rail = this.#railForces(dt, tw);
      this.#benFri(dt);
    }
    this.Fc.set(fx, fy, fz).add(this.railF ?? ZERO);
    this.Fn = sumN + rail;
    this.railN = rail;
    // kontaktkræfternes moment om tyngdepunktet: det rytteren skal balancere imod
    let mx = 0,
      my = 0,
      mz = 0;
    const C = this.com;
    for (const s of this.skis)
      if (!s.released)
        for (const g of s.segs) {
          const a = g.idx * 3,
            x = pos[a] - C.x,
            y = pos[a + 1] - C.y,
            z = pos[a + 2] - C.z;
          mx += T[a] + y * F[a + 2] - z * F[a + 1];
          my += T[a + 1] + z * F[a] - x * F[a + 2];
          mz += T[a + 2] + x * F[a + 1] - y * F[a];
        }
    this.Mc.set(mx, my, mz);
    const v = this.phys.v,
      v2 = this.phys.v2;
    for (let s = 0; s < this.skis.length; s++)
      for (const g of this.skis[s].segs) {
        const a = g.idx * 3;
        if (F[a] || F[a + 1] || F[a + 2]) {
          v.Set(F[a], F[a + 1], F[a + 2]);
          this.bodies[g.idx].AddForce(v);
          v2.Set(T[a], T[a + 1], T[a + 2]);
          this.bodies[g.idx].AddTorque(v2);
        }
      }
  }

  #push(i, px, py, pz, gx, gy, gz) {
    const a = i * 3,
      rx = px - this.pos[a],
      ry = py - this.pos[a + 1],
      rz = pz - this.pos[a + 2],
      { F, T } = this;
    F[a] += gx;
    F[a + 1] += gy;
    F[a + 2] += gz;
    T[a] += ry * gz - rz * gy;
    T[a + 1] += rz * gx - rx * gz;
    T[a + 2] += rx * gy - ry * gx;
    this.railF.x += gx;
    this.railF.y += gy;
    this.railF.z += gz;
  }

  /** I en hård landing synker skien op til 9 cm ned i railet. Så ville skinnebenet slå mod railets hårde form og sparke ham af. Derfor går det fri, mens foden står på railet. */
  #benFri(dt) {
    for (let i = 0; i < 2; i++) {
      const b = this.ben[i];
      b.t = this.skis[Math.min(i, this.skis.length - 1)].rail > 0 ? 0.15 : b.t - dt;
      if (b.t > 0 === b.fri) continue;
      b.fri = b.t > 0;
      this.phys.lag(this.bodies[b.krop], b.fri ? LAYER.SKINNEBEN : LAYER.BODY);
    }
  }
  #railForces(dt, tw) {
    const { pos, vel, ang, R } = this;
    (this.railF ??= V(0, 0, 0)).set(0, 0, 0);
    let sum = 0;
    this.railTouch = null;
    for (const ski of this.skis) {
      if (ski.released) continue;
      const m0 = ski.mid * 3,
        X = pos[m0],
        Y = pos[m0 + 1],
        Z = pos[m0 + 2];
      for (const r of this.terrain.rails) {
        if (-Z < r.smin - 1.5 || -Z > r.smax + 1.5 || X < r.xmin - 1.5 || X > r.xmax + 1.5) continue;
        const lines = r.tube ? [0] : [-0.72, 0.72];
        for (const g of ski.segs) {
          const i = g.idx,
            a = i * 3,
            m = i * 9,
            hl = g.len / 2,
            ax = -R[m + 2],
            ay = -R[m + 5],
            az = -R[m + 8],
            cx = pos[a] - R[m + 1] * 0.012,
            cy = pos[a + 1] - R[m + 4] * 0.012,
            cz = pos[a + 2] - R[m + 7] * 0.012,
            mid = i === ski.mid;
          for (const q of r.seg) {
            const hd = Math.hypot(q.dx, q.dz),
              ux = q.dx / hd,
              uz = q.dz / hd,
              wx0 = cx - q.ax,
              wz0 = cz - q.az,
              along0 = (wx0 * ux + wz0 * uz) / hd;
            if (along0 < -hl - 0.3 || along0 > q.l + hl + 0.3) continue;
            const cr = ax * uz - az * ux,
              hx = -uz,
              hz = ux; // hx,hz = vandret tværs af railet
            const hit = (px, py, pz, t, wgt) => {
              const top = q.ay + q.dy * t,
                pen = top - py;
              if (pen <= 0 || pen > 0.16) return;
              const rx = px - pos[a],
                ry = py - pos[a + 1],
                rz = pz - pos[a + 2];
              const vx = vel[a] + ang[a + 1] * rz - ang[a + 2] * ry,
                vy = vel[a + 1] + ang[a + 2] * rx - ang[a] * rz,
                vz = vel[a + 2] + ang[a] * ry - ang[a + 1] * rx;
              const nx = -ux * q.dy,
                ny = hd,
                nz = -uz * q.dy,
                vn = vx * nx + vy * ny + vz * nz,
                k = (mid ? 42000 : 9000) * wgt,
                c = (mid ? 460 : 40) * wgt,
                N = clamp((k * pen) / (1 + 5 * Math.max(0, vn)) - c * vn, 0, 7000); // stål giver ikke slaget tilbage. Uden det drejer han dobbelt så meget på railet efter en hård landing
              if (N <= 0) return;
              const vd = vx * q.dx + vy * q.dy + vz * q.dz,
                fr = -clamp(vd / 0.3, -1, 1) * tw.railFriction * N,
                vh = vx * hx + vz * hz,
                fh = -clamp(vh / 0.25, -1, 1) * Math.min(0.3 * N, 0.4 * 480 * Math.abs(vh));
              this.#push(i, px, py, pz, N * nx + fr * q.dx + fh * hx, N * ny + fr * q.dy, N * nz + fr * q.dz + fh * hz);
              sum += N;
              ski.rail += N;
              ski.load += N;
              this.railTouch = { rail: r, s: q.run + t, x: px, y: top, z: pz, v: vd, N, dir: q };
            };
            if (Math.abs(cr) > 0.35) {
              for (const o of lines) {
                const ox = q.ax + hx * o * r.hw,
                  oz = q.az + hz * o * r.hw,
                  dx = ox - cx,
                  dz = oz - cz,
                  s = (dx * uz - dz * ux) / cr;
                if (Math.abs(s) > hl) continue;
                const t = ((cx + ax * s - ox) * ux + (cz + az * s - oz) * uz) / hd;
                if (t < 0 || t >= q.l) continue;
                hit(cx + ax * s, cy + ay * s, cz + az * s, t, 1 / lines.length);
              }
            } else
              for (const s of [-0.5 * hl, 0.5 * hl]) {
                const px = cx + ax * s,
                  pz = cz + az * s,
                  t = ((px - q.ax) * ux + (pz - q.az) * uz) / hd;
                if (t < 0 || t >= q.l) continue;
                const lat = (px - q.ax) * hx + (pz - q.az) * hz;
                if (Math.abs(lat) > r.hw + 0.045) continue;
                hit(px, cy + ay * s, pz, t, 0.5);
              }
          }
        }
      }
    }
    return sum;
  }

  /** Lægger en stiv drejning (rad/s²) og en fælles acceleration på hele kroppen. Bruges kun af hjælpen og luftmodstanden. `ren` 1: kun et moment, intet skub (den løse stance). */
  field(alpha, acc, dt, ren = 0) {
    const { vel, ang, pos, com } = this,
      ax = alpha.x * dt,
      ay = alpha.y * dt,
      az = alpha.z * dt,
      lx = acc.x * dt,
      ly = acc.y * dt,
      lz = acc.z * dt,
      turn = Math.abs(ax) + Math.abs(ay) + Math.abs(az) > 1e-7;
    // Fødderne drejer ikke med. Derfor giver en drejning om det fælles tyngdepunkt et lille skub fremad eller tilbage.
    // Ved et almindeligt kast er det ubetydeligt, men i en butter arbejder hjælpen længe ad gangen. Dér drejes om kroppens eget tyngdepunkt, så det er et rent moment uden skub.
    let cx = com.x,
      cy = com.y,
      cz = com.z;
    const g = Math.max(this.glat ?? 0, ren);
    if (g > 0) {
      let m = 0,
        x = 0,
        y = 0,
        z = 0;
      for (let i = 0; i < this.n; i++)
        if (!this.isFoot[i]) {
          const k = this.mass[i];
          m += k;
          x += k * pos[i * 3];
          y += k * pos[i * 3 + 1];
          z += k * pos[i * 3 + 2];
        }
      cx += (x / m - cx) * g;
      cy += (y / m - cy) * g;
      cz += (z / m - cz) * g;
    }
    for (let i = 0; i < this.n; i++) {
      if (!this.#attached(i)) continue;
      const a = i * 3,
        rx = pos[a] - cx,
        ry = pos[a + 1] - cy,
        rz = pos[a + 2] - cz;
      vel[a] += lx;
      vel[a + 1] += ly;
      vel[a + 2] += lz;
      if (!turn || this.isFoot[i]) continue;
      vel[a] += ay * rz - az * ry;
      vel[a + 1] += az * rx - ax * rz;
      vel[a + 2] += ax * ry - ay * rx;
      ang[a] += ax;
      ang[a + 1] += ay;
      ang[a + 2] += az;
    }
  }

  /** Indre momentpar mellem to kroppe (summen er nul). */
  couple(i, j, tx, ty, tz) {
    const v = this.phys.v;
    v.Set(tx, ty, tz);
    this.bodies[i].AddTorque(v);
    v.Set(-tx, -ty, -tz);
    this.bodies[j].AddTorque(v);
  }

  // ------------------------------------------------------------------ muskler
  /** Sætter ledmotorernes styrke. mult: {gruppe: faktor} */
  strength(tone, tw, mult = {}) {
    for (const [name, j] of Object.entries(this.joints)) {
      const base = name.startsWith('spine')
        ? (mult.spine ?? 1)
        : name.startsWith('hip')
          ? (mult.hip ?? 1)
          : name.startsWith('knee')
            ? (mult.knee ?? 1)
            : name.startsWith('ankle')
              ? (mult.ankle ?? 1)
              : name === 'neck'
                ? (mult.neck ?? 1)
                : name.endsWith('L')
                  ? (mult.armL ?? 1) * (name.startsWith('elbow') ? (mult.albueL ?? 1) : 1)
                  : (mult.armR ?? 1) * (name.startsWith('elbow') ? (mult.albueR ?? 1) : 1);
      const s = tone * base * tw.muscle,
        pop = name.startsWith('knee') || name.startsWith('hip') ? tw.popPower : 1,
        thr = tw.throwPower,
        lim = name.startsWith('knee') ? (mult.kneeNm ?? 1e6) : 1e6,
        key =
          s * 1000 +
          pop * 10 +
          thr +
          (mult.legD ?? 1) * 1e5 +
          (mult.legK ?? 1) * 1e7 +
          (mult.hipK ?? 0) * 1e9 +
          lim * 1e-3 +
          (mult.ankleD ?? 0) * 1e11;
      if (Math.abs(key - j.scale) < 1e-6) continue;
      j.scale = key;
      const leg = name.startsWith('knee') || name.startsWith('hip'),
        legK = name.startsWith('hip') ? (mult.hipK ?? mult.legK ?? 1) : (mult.legK ?? 1),
        damp =
          Math.max(0.12, Math.sqrt(s)) * (leg ? (mult.legD ?? 1) : name.startsWith('ankle') ? (mult.ankleD ?? 1) : 1),
        stiff = s * (leg ? legK : 1); // stivhed og styrke er to ting: en landing bremses med blød fjeder, men fuld kraft
      if (j.type === 'hinge') spring(j.ms, j.k * stiff, j.d * damp, Math.min(lim, j.max * s * pop));
      else {
        spring(j.sw, j.k * stiff, j.d * damp, j.max * s * (name.startsWith('spine') ? thr : pop));
        spring(j.tw, j.kt * s, j.dt * damp, j.maxT * s * thr);
      }
    }
    // Flad og i en butter er skien blød (`bloed`). På kant ligger den i sit eget spor, der støtter den i hele længden, så dér er den så stiv som en almindelig ski.
    // Ellers bøjer den dobbelt så meget i et hårdt sving, drejer skarpere, end han læner sig, og så vælter han (tests/sim/haardesving.mjs).
    const nyFlex = this.flexSet !== tw.flex;
    this.flexSet = tw.flex;
    for (const s of this.skis) {
      const stiv = tw.flex * lerp(1, 1 / this.bloed, Math.round(32 * s.kant * (1 - this.ende)) / 32);
      if (s.stiv !== stiv) for (const h of s.hinges) spring(h.ms, h.k * stiv, h.d * Math.sqrt(stiv), 1e6);
      s.stiv = stiv;
      if (nyFlex)
        for (const h of s.hinges) if (h.stop) h.c.stop = { k: h.stop * tw.flex, d: h.d * 1.5 * Math.sqrt(tw.flex) };
    }
  }
  /** Sender en stilling til ledmotorerne som mål (relative rotationer). */
  target(pose, ankle = 0) {
    const r = pose.rot,
      t = _qa;
    const set = (j, a, b) => {
        t.copy(r[a]).conjugate().multiply(r[b]);
        aim(j.c.goal, t);
      },
      J = this.joints;
    set(J.spine1, 0, 1);
    set(J.spine2, 1, 2);
    set(J.neck, 2, 3);
    set(J.shoulderL, 2, 4);
    set(J.shoulderR, 2, 6);
    set(J.hipL, 0, 8);
    set(J.hipR, 0, 11);
    for (const [j, a, b] of [
      [J.ankleL, 9, 10],
      [J.ankleR, 12, 13],
    ]) {
      t.copy(r[a]).conjugate().multiply(r[b]).multiply(_qb.setFromAxisAngle(AX, ankle));
      aim(j.c.goal, t);
    }
    J.elbowL.c.goal = pose.elbow[0];
    J.elbowR.c.goal = pose.elbow[1];
    J.kneeL.c.goal = pose.knee[0];
    J.kneeR.c.goal = pose.knee[1];
  }

  /** Anbringer hele rytteren i en stilling: fodramme (p, q) og fælles hastighed. */
  place(pose, p, q, v) {
    for (const c of this.contacts) c.skip = 0;
    const w = V(0, 0, 0),
      qq = new Quaternion(),
      { phys } = this;
    for (let i = 0; i < 2; i++) this.letGo(i);
    const put = (i, lp, lq) => {
      w.copy(lp).applyQuaternion(q).add(p);
      qq.copy(q).multiply(lq);
      phys.put(i, w, qq, v, ZERO);
    };
    for (let i = 0; i < NPART; i++) put(i, pose.pos[i], pose.rot[i]);
    for (const s of this.skis) {
      const by = qAxis(AY, this.boardYaw),
        base = this.gear === 'board' ? V(0, 0, 0) : pose.pos[10 + s.i * 3].clone().add(V(0, -0.105, 0));
      const yq = this.gear === 'board' ? by : pose.rot[10 + s.i * 3];
      for (const g of s.segs) put(g.idx, V(0, 0.012, g.zc).applyQuaternion(yq).add(base), yq);
      for (const f of s.fixed)
        f.on = f.c.on = true;
      s.released = false;
    }
    for (const c of this.contacts) c.b = 0;
    for (const s of this.skis) s.kant = 0;
    phys.tree();
    phys.refresh();
    phys.settle();
    this.read();
    this.momentum();
  }

  release(si) {
    const s = this.skis[si];
    if (s.released) return false;
    for (const f of s.fixed) f.on = f.c.on = false;
    this.phys.tree();
    s.released = true;
    for (let i = 0; i < 2; i++) if (this.grab[i]?.ski === si) this.letGo(i);
    return true;
  }

  // ------------------------------------------------------------------ greb
  hand(i, out) {
    return this.point(5 + i * 2, this.sk.off.grip, out);
  }
  /** Punkt på skiens kant. along -1..1 (hale..snude), side -1/1 = venstre/højre kant i skiens ramme. */
  skiPoint(si, along, side, out, seg = {}) {
    const s = this.skis[si],
      z = -along * s.L * 0.5;
    let g = s.segs[0];
    for (const c of s.segs) if (Math.abs(z - c.zc) <= c.len / 2 + 1e-6) g = c;
    if (Math.abs(along) > 0.99) g = s.segs[along > 0 ? 4 : 0];
    const w = this.#width(this.shape, z, s.zt);
    seg.idx = g.idx;
    return this.point(g.idx, _v1.set(side * w, 0.004, z - g.zc), out);
  }
  halfWidth(z) {
    return this.#width(this.shape, z, this.skis[0].zt);
  }
  /** Kropsstillingen, der får hånd i til at nå grebet G. Regnes ud én gang og gemmes. */
  grabPose(i, G, si, side, akse = 0, Im = 0, start = null, id = 0) {
    return grabPose(this, i, G, si, side, akse, Im, start, id);
  }
  /** Se grabShape i reach.js. */
  grabShape(i, G, si, side, akse, In, tx = 0, ty = 0) {
    return grabShape(this, i, G, si, side, akse, In, tx, ty);
  }
  /** Hånd og ski trækkes mod hinanden med kraften f langs linjen mellem dem. Et indre kraftpar: hele kroppens fart og rotation er de samme bagefter. */
  pull(i, si, along, side, f) {
    const seg = {},
      p = this.skiPoint(si, along, side, _pa, seg),
      h = this.hand(i, _pb),
      l = p.distanceTo(h);
    if (l < 1e-3) return;
    const k = f / l,
      { v, r } = this.phys,
      x = (p.x - h.x) * k,
      y = (p.y - h.y) * k,
      z = (p.z - h.z) * k;
    v.Set(x, y, z);
    r.Set(h.x, h.y, h.z);
    this.bodies[5 + i * 2].AddForce(v, r);
    v.Set(-x, -y, -z);
    r.Set(p.x, p.y, p.z);
    this.bodies[seg.idx].AddForce(v, r);
  }
  hold(i, si, along, side) {
    const seg = {},
      p = this.skiPoint(si, along, side, V(0, 0, 0), seg),
      h = this.hand(i, V(0, 0, 0)),
      c = this.phys.grip(5 + i * 2, seg.idx, h, p);
    this.grab[i] = { c, ski: si, along, side, seg: seg.idx, t: 0 };
    return this.grab[i];
  }
  letGo(i) {
    if (!this.grab[i]) return;
    this.phys.ungrip(this.grab[i].c);
    this.grab[i] = null;
  }
  gripLoad(i) {
    return this.grab[i]?.c.N ?? 0;
  }
}

const spring = (s, k, d, max) => {
    s.k = k;
    s.d = d;
    s.max = max;
  },
  aim = (goal, q) => {
    goal[0] = q.x;
    goal[1] = q.y;
    goal[2] = q.z;
    goal[3] = q.w;
  };
const _pa = V(0, 0, 0),
  _pb = V(0, 0, 0),
  ZERO = V(0, 0, 0),
  _qa = new Quaternion(),
  _qb = new Quaternion(),
  _v1 = V(0, 0, 0);
/** Løser I x = b for en symmetrisk 3x3. */
export function solve3(I, b, out) {
  const [a, d, e, , f, g, , , h] = I,
    A = f * h - g * g,
    B = e * g - d * h,
    C = d * g - e * f,
    det = a * A + d * B + e * C;
  if (Math.abs(det) < 1e-9) return out.set(0, 0, 0);
  const s = 1 / det;
  return out.set(
    (A * b.x + B * b.y + C * b.z) * s,
    (B * b.x + (a * h - e * e) * b.y + (d * e - a * g) * b.z) * s,
    (C * b.x + (d * e - a * g) * b.y + (a * f - d * d) * b.z) * s,
  );
}
export { lerp };
