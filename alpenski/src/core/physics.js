/**
 * The physics of the skier, in plain JavaScript.
 *
 * The original game runs on Jolt, which is WebAssembly, and a Wylnn game has none. A general engine in JavaScript would be far too slow at
 * 480 steps a second, so this one can do only what the game needs: a skier who is a tree of bodies. Instead of going round the joints
 * many times, as Jolt does, it solves the whole tree exactly in one trip from the hands and ski tips to the pelvis and back (Featherstone's
 * articulated-body method, on the level of velocities). Joints never come apart, muscles are implicit springs and so always stable, and
 * a step costs a small part of what it did.
 *
 * What the body bumps into (snow, rails, trees, itself) pushes back as a stiff, damped spring. The skis are not in here: rider.js has the
 * snow under them.
 */
export const LAYER = { STATIC: 0, BODY: 1, SKI: 2, RAIL: 3, SKINNEBEN: 4 };

const FREE = 0,
  BALL = 1,
  HINGE = 2,
  FIXED = 3;
/** How hard a joint stops at its end, and which part of the error it takes back in each step. */
const LIMIT = 40,
  BETA = 0.2;

/** Three or four numbers with the names that the rest of the core knows from Jolt. */
class Numbers {
  constructor(x = 0, y = 0, z = 0, w = 1) {
    this.Set(x, y, z, w);
  }
  Set(x, y, z, w = 1) {
    this.x = x;
    this.y = y;
    this.z = z;
    this.w = w;
  }
}

/** One body as rider.js and controller.js see it. The numbers are in the arrays of `Physics`. */
class Body {
  constructor(phys, i) {
    this.phys = phys;
    this.i = i;
  }
  /** Without a point the force goes through the center of mass. */
  AddForce(f, at) {
    const { F, T, pos } = this.phys,
      a = this.i * 3;
    F[a] += f.x;
    F[a + 1] += f.y;
    F[a + 2] += f.z;
    if (!at) return;
    const x = at.x - pos[a],
      y = at.y - pos[a + 1],
      z = at.z - pos[a + 2];
    T[a] += y * f.z - z * f.y;
    T[a + 1] += z * f.x - x * f.z;
    T[a + 2] += x * f.y - y * f.x;
  }
  AddTorque(t) {
    const { T } = this.phys,
      a = this.i * 3;
    T[a] += t.x;
    T[a + 1] += t.y;
    T[a + 2] += t.z;
  }
  ResetForce() {
    this.phys.F.fill(0, this.i * 3, this.i * 3 + 3);
  }
  ResetTorque() {
    this.phys.T.fill(0, this.i * 3, this.i * 3 + 3);
  }
}

const spring = () => ({ k: 0, d: 0, max: 1e9 });
export class Physics {
  constructor(terrain) {
    this.terrain = terrain;
    this.v = new Numbers();
    this.v2 = new Numbers();
    this.r = new Numbers();
    this.q = new Numbers();
    this.g = 9.81;
    this.clear();
  }
  setGravity(g) {
    this.g = g;
  }

  // ------------------------------------------------------------------ building
  clear() {
    this.defs = [];
    this.joints = [];
    this.grips = [];
    this.pairs = [];
    this.n = 0;
  }
  box(x, y, z) {
    return { kind: 'box', x, y, z };
  }
  capsule(half, r) {
    return { kind: 'capsule', half, r };
  }
  sphere(r) {
    return { kind: 'sphere', r };
  }
  dynamic(shape, mass, { layer = LAYER.BODY, friction = 0.35, inertia = 1, minI = 0 } = {}) {
    let ix, iy, iz;
    if (shape.kind === 'box') {
      ix = (mass * (shape.y ** 2 + shape.z ** 2)) / 3;
      iy = (mass * (shape.x ** 2 + shape.z ** 2)) / 3;
      iz = (mass * (shape.x ** 2 + shape.y ** 2)) / 3;
    } else if (shape.kind === 'sphere') ix = iy = iz = 0.4 * mass * shape.r ** 2;
    else {
      const { r, half: h } = shape,
        cyl = 2 * h * r * r,
        ball = (4 / 3) * r ** 3,
        mc = (mass * cyl) / (cyl + ball),
        mb = mass - mc;
      iy = 0.5 * mc * r * r + 0.4 * mb * r * r;
      ix = iz = mc * (r * r * 0.25 + (h * h) / 3) + mb * (0.4 * r * r + h * h + 0.75 * h * r);
    }
    const I = [ix, iy, iz].map((x) => Math.max(minI, x * inertia));
    this.defs.push({ shape, mass, layer, friction, I });
    return new Body(this, this.defs.length - 1);
  }
  /** Two bodies that can bump into each other. All others go through. */
  collide(a, b) {
    this.pairs.push([a, b]);
  }
  #joint(type, a, b, p1, p2, more) {
    const j = { type, a, b, p1: [p1.x, p1.y, p1.z], p2: [p2.x, p2.y, p2.z], on: true, limitNm: 0, ...more };
    this.joints.push(j);
    return j;
  }
  /** A ball joint. `frame` (a quaternion in the first body) is the middle of its range; `bend`, `side` and `twist` are how far it goes from there. */
  ball(a, b, p1, p2, frame, bend, side, twist) {
    return this.#joint(BALL, a, b, p1, p2, {
      swing: spring(),
      twist: spring(),
      goal: [0, 0, 0, 1],
      frame: [frame.x, frame.y, frame.z, frame.w],
      lim: [side, bend, twist],
      tan: [side, bend, twist].map((a) => (a < Math.PI ? Math.tan(a / 2) : 1e9)),
      ends: [],
      held: [0, 0, 0],
    });
  }
  /** A hinge round the X axis of both bodies. */
  hinge(a, b, p1, p2, min, max) {
    return this.#joint(HINGE, a, b, p1, p2, { motor: spring(), goal: 0, min, max, stop: null, held: false, push: 0 });
  }
  /** The second body stands turned by `yaw` on the first one. */
  fixed(a, b, p1, p2) {
    return this.#joint(FIXED, a, b, p1, p2, {});
  }
  /** Call this once when all bodies and joints are there. */
  build() {
    const D = this.defs,
      n = (this.n = D.length),
      A = (k) => new Float64Array(n * k);
    this.pos = A(3);
    this.rot = A(4);
    this.vel = A(3);
    this.ang = A(3);
    this.F = A(3);
    this.T = A(3);
    /** Rotation matrices, by rows, and the inertia in the world as xx xy xz yy yz zz. */
    this.R = A(9);
    this.Iw = A(6);
    this.mass = Float64Array.from(D, (d) => d.mass);
    this.Ib = A(3);
    D.forEach((d, i) => this.Ib.set(d.I, i * 3));
    // the articulated bodies: J (symmetric), H, M (symmetric), and the momentum
    this.J = A(6);
    this.H = A(9);
    this.M = A(6);
    this.b = A(6);
    // per joint, at its anchor
    this.Jq = A(6);
    this.Hq = A(9);
    this.Di = A(6);
    this.K = A(6);
    this.t0 = A(3);
    this.sq = A(3);
    this.rc = A(3);
    this.rp = A(3);
    this.ax = A(3);
    this.Ur = A(6);
    this.di = A(1);
    this.tau = A(1);
    this.qb = A(6);
    /** What a pull at the hand does to all bodies: three directions for each of two hands. */
    this.resp = Array.from({ length: 6 }, () => A(6));
    for (let i = 0; i < n; i++) this.rot[i * 4 + 3] = 1;
    this.#balls();
    this.tree();
    this.refresh();
  }
  /** The order of the solver: parents first. Called again when a ski comes off. */
  tree() {
    const n = this.n,
      up = Array(n).fill(null),
      next = Array.from({ length: n }, () => []);
    for (const j of this.joints) {
      if (!j.on) continue;
      up[j.b] = j;
      next[j.a].push(j.b);
    }
    this.up = up;
    this.ord = [];
    const walk = (i) => {
      this.ord.push(i);
      next[i].forEach(walk);
    };
    this.roots = [];
    for (let i = 0; i < n; i++)
      if (!up[i]) {
        const from = this.ord.length;
        walk(i);
        this.roots.push({ from, to: this.ord.length, m: this.ord.slice(from).reduce((s, k) => s + this.mass[k], 0) });
      }
    this.leaf = Uint8Array.from(next, (l) => (l.length ? 0 : 1));
  }
  /** What the body is made of for bumping into things: balls in the snow and on rails, and rods against each other. */
  #balls() {
    this.balls = [];
    this.rods = this.defs.map(({ shape: s, layer }) => {
      if (layer !== LAYER.BODY) return null;
      if (s.kind === 'sphere') return { x: 0, y: 0, r: s.r };
      if (s.kind === 'capsule') return { x: 0, y: s.half, r: s.r };
      const r = Math.min(s.y, s.z);
      return { x: s.x - r, y: 0, r };
    });
    this.rods.forEach((q, i) => {
      if (!q) return;
      for (const k of q.x || q.y ? [-1, 1] : [0]) this.balls.push({ i, x: q.x * k, y: q.y * k, r: q.r, mu: Math.sqrt(this.defs[i].friction * 0.28) });
    });
  }

  // ------------------------------------------------------------------ state
  put(i, p, q, v, w) {
    const a = i * 3,
      e = i * 4;
    this.pos[a] = p.x;
    this.pos[a + 1] = p.y;
    this.pos[a + 2] = p.z;
    this.rot[e] = q.x;
    this.rot[e + 1] = q.y;
    this.rot[e + 2] = q.z;
    this.rot[e + 3] = q.w;
    this.vel[a] = v.x;
    this.vel[a + 1] = v.y;
    this.vel[a + 2] = v.z;
    this.ang[a] = w.x;
    this.ang[a + 1] = w.y;
    this.ang[a + 2] = w.z;
  }
  /** After `put`: nothing that was known about the surroundings is true any more. */
  settle() {
    this.clearance = NaN;
    this.tick = 0;
    for (const q of this.balls) q.skip = 0;
  }
  /** Rotation matrices and inertia from the quaternions. */
  refresh() {
    const { n, rot, R, Iw, Ib } = this;
    for (let i = 0; i < n; i++) {
      const e = i * 4,
        m = i * 9,
        s = i * 6,
        x = rot[e],
        y = rot[e + 1],
        z = rot[e + 2],
        w = rot[e + 3],
        a = 1 - 2 * (y * y + z * z),
        b = 2 * (x * y - z * w),
        c = 2 * (x * z + y * w),
        d = 2 * (x * y + z * w),
        f = 1 - 2 * (x * x + z * z),
        g = 2 * (y * z - x * w),
        h = 2 * (x * z - y * w),
        k = 2 * (y * z + x * w),
        l = 1 - 2 * (x * x + y * y),
        I = Ib[i * 3],
        J = Ib[i * 3 + 1],
        K = Ib[i * 3 + 2];
      R[m] = a;
      R[m + 1] = b;
      R[m + 2] = c;
      R[m + 3] = d;
      R[m + 4] = f;
      R[m + 5] = g;
      R[m + 6] = h;
      R[m + 7] = k;
      R[m + 8] = l;
      Iw[s] = a * a * I + b * b * J + c * c * K;
      Iw[s + 1] = a * d * I + b * f * J + c * g * K;
      Iw[s + 2] = a * h * I + b * k * J + c * l * K;
      Iw[s + 3] = d * d * I + f * f * J + g * g * K;
      Iw[s + 4] = d * h * I + f * k * J + g * l * K;
      Iw[s + 5] = h * h * I + k * k * J + l * l * K;
    }
  }

  // ------------------------------------------------------------------ one step
  step(dt) {
    this.dt = dt;
    this.#bumps(dt);
    this.#muscles(dt);
    this.#inwards(dt);
    this.#outwards();
    if (this.grips.length) this.#grips(dt);
    this.#move(dt);
    this.F.fill(0);
    this.T.fill(0);
  }

  /** Muscles and the ends of the joints as implicit springs: t0 is the push now, K how much it gives way during the step. */
  #muscles(dt) {
    const { ord, up, rot, R, ang, K, t0, ax, tau, di, rc, rp, n } = this;
    for (let o = 0; o < n; o++) {
      const i = ord[o],
        j = up[i];
      if (!j) continue;
      const p = j.a,
        a = i * 3,
        b = p * 3,
        m = i * 9,
        l = p * 9,
        p1 = j.p1,
        p2 = j.p2,
        x1 = p1[0],
        y1 = p1[1],
        z1 = p1[2],
        x2 = p2[0],
        y2 = p2[1],
        z2 = p2[2];
      rc[a] = R[m] * x2 + R[m + 1] * y2 + R[m + 2] * z2;
      rc[a + 1] = R[m + 3] * x2 + R[m + 4] * y2 + R[m + 5] * z2;
      rc[a + 2] = R[m + 6] * x2 + R[m + 7] * y2 + R[m + 8] * z2;
      rp[a] = R[l] * x1 + R[l + 1] * y1 + R[l + 2] * z1;
      rp[a + 1] = R[l + 3] * x1 + R[l + 4] * y1 + R[l + 5] * z1;
      rp[a + 2] = R[l + 6] * x1 + R[l + 7] * y1 + R[l + 8] * z1;
      if (j.type === FIXED) continue;
      const wx = ang[a] - ang[b],
        wy = ang[a + 1] - ang[b + 1],
        wz = ang[a + 2] - ang[b + 2],
        e = i * 4,
        f = p * 4,
        // how the second body stands as seen from the first one
        ux = -rot[f],
        uy = -rot[f + 1],
        uz = -rot[f + 2],
        uw = rot[f + 3],
        vx = rot[e],
        vy = rot[e + 1],
        vz = rot[e + 2],
        vw = rot[e + 3],
        qx = uw * vx + ux * vw + uy * vz - uz * vy,
        qy = uw * vy - ux * vz + uy * vw + uz * vx,
        qz = uw * vz + ux * vy - uy * vx + uz * vw,
        qw = uw * vw - ux * vx - uy * vy - uz * vz;
      if (j.type === HINGE) {
        const x = R[l],
          y = R[l + 3],
          z = R[l + 6],
          s = j.motor;
        ax[a] = x;
        ax[a + 1] = y;
        ax[a + 2] = z;
        let A = 2 * Math.atan2(qx, qw);
        if (A > Math.PI) A -= 2 * Math.PI;
        else if (A < -Math.PI) A += 2 * Math.PI;
        j.angle = A;
        const w = wx * x + wy * y + wz * z,
          err = j.goal - A,
          c = s.d + dt * s.k,
          T = s.k * err - c * w;
        let t, k;
        if (T > s.max) {
          t = s.max * dt;
          k = 0;
        } else if (T < -s.max) {
          t = -s.max * dt;
          k = 0;
        } else {
          t = s.k * err * dt;
          k = c * dt;
        }
        const over = A > j.max ? A - j.max : A < j.min ? A - j.min : 0;
        j.push = 0;
        if (!over) j.held = false;
        else {
          if (j.stop) {
            const c2 = j.stop.d + dt * j.stop.k,
              S = -j.stop.k * over - c2 * w;
            if (S * over < 0) {
              t -= j.stop.k * over * dt;
              k += c2 * dt;
            }
          } else {
            const back = (-BETA * over) / dt;
            // a stop can push but not hold: it works while the joint wants out, or while it had to push in the last step
            if (j.held || (over > 0 ? w > back : w < back)) {
              j.push = back;
              t += LIMIT * back;
              k += LIMIT;
            }
          }
        }
        tau[i] = t;
        di[i] = k;
        continue;
      }
      // Ball joint. The way to the goal, as an axis in the first body: q_rel⁻¹ and goal
      const goal = j.goal,
        gx = goal[0],
        gy = goal[1],
        gz = goal[2],
        gw = goal[3];
      let ex = -gw * qx + gx * qw - gy * qz + gz * qy,
        ey = -gw * qy + gx * qz + gy * qw - gz * qx,
        ez = -gw * qz - gx * qy + gy * qx + gz * qw;
      const ew = gw * qw + gx * qx + gy * qy + gz * qz,
        sg = ew < 0 ? -2 : 2;
      ex *= sg;
      ey *= sg;
      ez *= sg;
      const Ex = R[l] * ex + R[l + 1] * ey + R[l + 2] * ez,
        Ey = R[l + 3] * ex + R[l + 4] * ey + R[l + 5] * ez,
        Ez = R[l + 6] * ex + R[l + 7] * ey + R[l + 8] * ez,
        // the length of the second body: round it a joint twists, across it swings
        tx = R[m + 1],
        ty = R[m + 4],
        tz = R[m + 7],
        S = j.swing,
        W = j.twist,
        et = Ex * tx + Ey * ty + Ez * tz,
        wt = wx * tx + wy * ty + wz * tz,
        ct = W.d + dt * W.k,
        cs = S.d + dt * S.k;
      let Tt = W.k * et,
        kt = ct * dt;
      const Tn = Tt - ct * wt;
      if (Tn > W.max || Tn < -W.max) {
        Tt = Tn > 0 ? W.max : -W.max;
        kt = 0;
      }
      let sx = S.k * (Ex - et * tx),
        sy = S.k * (Ey - et * ty),
        sz = S.k * (Ez - et * tz),
        ks = cs * dt;
      const nx = sx - cs * (wx - wt * tx),
        ny = sy - cs * (wy - wt * ty),
        nz = sz - cs * (wz - wt * tz),
        nn = nx * nx + ny * ny + nz * nz;
      let k1 = 0,
        k3 = 0;
      const strained = nn > S.max * S.max;
      if (strained) {
        // The muscle has a limit of its own for each of the two ways to swing: round the X and the Z axis of the second body
        const x1 = R[m],
          y1 = R[m + 3],
          z1 = R[m + 6],
          x3 = R[m + 2],
          y3 = R[m + 5],
          z3 = R[m + 8],
          n1 = nx * x1 + ny * y1 + nz * z1,
          n3 = nx * x3 + ny * y3 + nz * z3;
        let t1 = sx * x1 + sy * y1 + sz * z1,
          t3 = sx * x3 + sy * y3 + sz * z3;
        k1 = k3 = ks;
        if (n1 > S.max || n1 < -S.max) {
          t1 = n1 > 0 ? S.max : -S.max;
          k1 = 0;
        }
        if (n3 > S.max || n3 < -S.max) {
          t3 = n3 > 0 ? S.max : -S.max;
          k3 = 0;
        }
        sx = t1 * x1 + t3 * x3;
        sy = t1 * y1 + t3 * y3;
        sz = t1 * z1 + t3 * z3;
        ks = 0;
      }
      let bx = (sx + Tt * tx) * dt,
        by = (sy + Tt * ty) * dt,
        bz = (sz + Tt * tz) * dt;
      const s = i * 6,
        kd = kt - ks;
      K[s] = ks + kd * tx * tx;
      K[s + 1] = kd * tx * ty;
      K[s + 2] = kd * tx * tz;
      K[s + 3] = ks + kd * ty * ty;
      K[s + 4] = kd * ty * tz;
      K[s + 5] = ks + kd * tz * tz;
      if (strained)
        for (let q = 0; q < 3; q += 2) {
          const k = q ? k3 : k1,
            x = R[m + q],
            y = R[m + 3 + q],
            z = R[m + 6 + q];
          K[s] += k * x * x;
          K[s + 1] += k * x * y;
          K[s + 2] += k * x * z;
          K[s + 3] += k * y * y;
          K[s + 4] += k * y * z;
          K[s + 5] += k * z * z;
        }
      // The ends of the joint, measured from the middle of its range: twist round -Y, bend round X, sidewards round -Z
      const frame = j.frame,
        fx = frame[0],
        fy = frame[1],
        fz = frame[2],
        fw = frame[3],
        px = fw * qx - fx * qw - fy * qz + fz * qy,
        py = fw * qy + fx * qz - fy * qw - fz * qx,
        pz = fw * qz - fx * qy + fy * qx - fz * qw,
        pw = fw * qw + fx * qx + fy * qy + fz * qz,
        cx = -py, // the same turn in the frame (twist, side, bend)
        cy = -pz,
        cz = px,
        h = Math.sqrt(pw * pw + cx * cx) || 1e-9,
        yy = (cy * pw - cx * cz) / h,
        zz = (cz * pw + cx * cy) / h;
      j.limitNm = 0;
      let hit = 0;
      for (let q = 0; q < 3; q++) {
        const T = j.tan[q];
        // inside the range, seen without working out the angle
        if (q === 2 ? pw > 0 && cx <= pw * T && cx >= -pw * T : q ? zz <= h * T && zz >= -h * T : yy <= h * T && yy >= -h * T) {
          j.held[q] = 0;
          continue;
        }
        let A = q === 0 ? 2 * Math.atan2(yy, h) : q === 1 ? 2 * Math.atan2(zz, h) : 2 * Math.atan2(cx, pw);
        if (A > Math.PI) A -= 2 * Math.PI;
        else if (A < -Math.PI) A += 2 * Math.PI;
        const L = j.lim[q],
          over = A > L ? A - L : A < -L ? A + L : 0;
        if (!over) {
          j.held[q] = 0;
          continue;
        }
        // the axis in the world
        let lx, ly, lz;
        if (q === 2) {
          lx = -tx;
          ly = -ty;
          lz = -tz;
        } else {
          let ox, oy, oz;
          if (q === 1) {
            ox = 1 - 2 * (fy * fy + fz * fz);
            oy = 2 * (fx * fy + fz * fw);
            oz = 2 * (fx * fz - fy * fw);
          } else {
            ox = -2 * (fx * fz + fy * fw);
            oy = -2 * (fy * fz - fx * fw);
            oz = -1 + 2 * (fx * fx + fy * fy);
          }
          lx = R[l] * ox + R[l + 1] * oy + R[l + 2] * oz;
          ly = R[l + 3] * ox + R[l + 4] * oy + R[l + 5] * oz;
          lz = R[l + 6] * ox + R[l + 7] * oy + R[l + 8] * oz;
        }
        const back = (-BETA * over) / dt,
          w = wx * lx + wy * ly + wz * lz;
        if (!j.held[q] && (over > 0 ? w <= back : w >= back)) continue;
        hit = 1;
        const t = LIMIT * back;
        bx += t * lx;
        by += t * ly;
        bz += t * lz;
        K[s] += LIMIT * lx * lx;
        K[s + 1] += LIMIT * lx * ly;
        K[s + 2] += LIMIT * lx * lz;
        K[s + 3] += LIMIT * ly * ly;
        K[s + 4] += LIMIT * ly * lz;
        K[s + 5] += LIMIT * lz * lz;
        j.ends.push(q, lx, ly, lz, back);
      }
      if (!hit) j.held[0] = j.held[1] = j.held[2] = 0;
      t0[a] = bx;
      t0[a + 1] = by;
      t0[a + 2] = bz;
    }
  }

  /** From the tips to the pelvis: what does each part of the tree feel like where it is held? */
  #inwards(dt) {
    const { ord, up, n, J, H, M, b, Iw, mass, vel, ang, F, T, leaf, g } = this,
      { Jq, Hq, Di, K, t0, sq, rc, rp, ax, Ur, di, tau, qb } = this;
    for (let i = 0; i < n; i++) {
      const s = i * 6,
        h = i * 9,
        a = i * 3,
        m = mass[i],
        wx = ang[a],
        wy = ang[a + 1],
        wz = ang[a + 2],
        A = Iw[s],
        B = Iw[s + 1],
        C = Iw[s + 2],
        D = Iw[s + 3],
        E = Iw[s + 4],
        G = Iw[s + 5],
        lx = A * wx + B * wy + C * wz,
        ly = B * wx + D * wy + E * wz,
        lz = C * wx + E * wy + G * wz;
      J[s] = A;
      J[s + 1] = B;
      J[s + 2] = C;
      J[s + 3] = D;
      J[s + 4] = E;
      J[s + 5] = G;
      M[s] = M[s + 3] = M[s + 5] = m;
      M[s + 1] = M[s + 2] = M[s + 4] = 0;
      H[h] = H[h + 1] = H[h + 2] = H[h + 3] = H[h + 4] = H[h + 5] = H[h + 6] = H[h + 7] = H[h + 8] = 0;
      b[s] = lx + dt * (T[a] - wy * lz + wz * ly);
      b[s + 1] = ly + dt * (T[a + 1] - wz * lx + wx * lz);
      b[s + 2] = lz + dt * (T[a + 2] - wx * ly + wy * lx);
      b[s + 3] = m * vel[a] + dt * F[a];
      b[s + 4] = m * vel[a + 1] + dt * (F[a + 1] - m * g);
      b[s + 5] = m * vel[a + 2] + dt * F[a + 2];
    }
    for (let o = n - 1; o >= 0; o--) {
      const i = ord[o],
        j = up[i];
      if (!j) continue;
      const s = i * 6,
        h = i * 9,
        a = i * 3,
        x = -rc[a],
        y = -rc[a + 1],
        z = -rc[a + 2];
      // --- to the anchor
      let Mxx = M[s],
        Mxy = M[s + 1],
        Mxz = M[s + 2],
        Myy = M[s + 3],
        Myz = M[s + 4],
        Mzz = M[s + 5],
        h0,
        h1,
        h2,
        h3,
        h4,
        h5,
        h6,
        h7,
        h8,
        jxx = J[s],
        jxy = J[s + 1],
        jxz = J[s + 2],
        jyy = J[s + 3],
        jyz = J[s + 4],
        jzz = J[s + 5];
      if (leaf[i]) {
        const m = Mxx;
        h0 = h4 = h8 = 0;
        h1 = -m * z;
        h2 = m * y;
        h3 = m * z;
        h5 = -m * x;
        h6 = -m * y;
        h7 = m * x;
        jxx += m * (y * y + z * z);
        jxy -= m * x * y;
        jxz -= m * x * z;
        jyy += m * (x * x + z * z);
        jyz -= m * y * z;
        jzz += m * (x * x + y * y);
      } else {
        const a0 = H[h],
          a1 = H[h + 1],
          a2 = H[h + 2],
          a3 = H[h + 3],
          a4 = H[h + 4],
          a5 = H[h + 5],
          a6 = H[h + 6],
          a7 = H[h + 7],
          a8 = H[h + 8];
        // H + [r]M
        h0 = a0 - z * Mxy + y * Mxz;
        h1 = a1 - z * Myy + y * Myz;
        h2 = a2 - z * Myz + y * Mzz;
        h3 = a3 + z * Mxx - x * Mxz;
        h4 = a4 + z * Mxy - x * Myz;
        h5 = a5 + z * Mxz - x * Mzz;
        h6 = a6 - y * Mxx + x * Mxy;
        h7 = a7 - y * Mxy + x * Myy;
        h8 = a8 - y * Mxz + x * Myz;
        // J + [r]Hᵀ - H'[r]
        jxx += y * a2 - z * a1 - (h1 * z - h2 * y);
        jxy += y * a5 - z * a4 - (h2 * x - h0 * z);
        jxz += y * a8 - z * a7 - (h0 * y - h1 * x);
        jyy += z * a3 - x * a5 - (h5 * x - h3 * z);
        jyz += z * a6 - x * a8 - (h3 * y - h4 * x);
        jzz += x * a7 - y * a6 - (h6 * y - h7 * x);
      }
      let fx = b[s + 3],
        fy = b[s + 4],
        fz = b[s + 5],
        lx = b[s] + y * fz - z * fy,
        ly = b[s + 1] + z * fx - x * fz,
        lz = b[s + 2] + x * fy - y * fx;
      // --- through the joint
      if (j.type === HINGE) {
        const ux = ax[a],
          uy = ax[a + 1],
          uz = ax[a + 2],
          p0 = jxx * ux + jxy * uy + jxz * uz,
          p1 = jxy * ux + jyy * uy + jyz * uz,
          p2 = jxz * ux + jyz * uy + jzz * uz,
          p3 = h0 * ux + h3 * uy + h6 * uz,
          p4 = h1 * ux + h4 * uy + h7 * uz,
          p5 = h2 * ux + h5 * uy + h8 * uz,
          d = 1 / (ux * p0 + uy * p1 + uz * p2 + di[i]),
          q = (ux * lx + uy * ly + uz * lz + tau[i]) * d;
        di[i] = d;
        tau[i] = q;
        Ur[s] = p0;
        Ur[s + 1] = p1;
        Ur[s + 2] = p2;
        Ur[s + 3] = p3;
        Ur[s + 4] = p4;
        Ur[s + 5] = p5;
        const d0 = p0 * d,
          d1 = p1 * d,
          d2 = p2 * d,
          d3 = p3 * d,
          d4 = p4 * d,
          d5 = p5 * d;
        jxx -= d0 * p0;
        jxy -= d0 * p1;
        jxz -= d0 * p2;
        jyy -= d1 * p1;
        jyz -= d1 * p2;
        jzz -= d2 * p2;
        h0 -= d0 * p3;
        h1 -= d0 * p4;
        h2 -= d0 * p5;
        h3 -= d1 * p3;
        h4 -= d1 * p4;
        h5 -= d1 * p5;
        h6 -= d2 * p3;
        h7 -= d2 * p4;
        h8 -= d2 * p5;
        Mxx -= d3 * p3;
        Mxy -= d3 * p4;
        Mxz -= d3 * p5;
        Myy -= d4 * p4;
        Myz -= d4 * p5;
        Mzz -= d5 * p5;
        lx -= p0 * q;
        ly -= p1 * q;
        lz -= p2 * q;
        fx -= p3 * q;
        fy -= p4 * q;
        fz -= p5 * q;
      } else if (j.type === BALL) {
        const A = jxx + K[s],
          B = jxy + K[s + 1],
          C = jxz + K[s + 2],
          D = jyy + K[s + 3],
          E = jyz + K[s + 4],
          G = jzz + K[s + 5],
          c0 = D * G - E * E,
          c1 = C * E - B * G,
          c2 = B * E - C * D,
          k = 1 / (A * c0 + B * c1 + C * c2),
          i0 = c0 * k,
          i1 = c1 * k,
          i2 = c2 * k,
          i3 = (A * G - C * C) * k,
          i4 = (B * C - A * E) * k,
          i5 = (A * D - B * B) * k,
          tx = lx + t0[a],
          ty = ly + t0[a + 1],
          tz = lz + t0[a + 2],
          ux = i0 * tx + i1 * ty + i2 * tz,
          uy = i1 * tx + i3 * ty + i4 * tz,
          uz = i2 * tx + i4 * ty + i5 * tz;
        Jq[s] = jxx;
        Jq[s + 1] = jxy;
        Jq[s + 2] = jxz;
        Jq[s + 3] = jyy;
        Jq[s + 4] = jyz;
        Jq[s + 5] = jzz;
        Hq[h] = h0;
        Hq[h + 1] = h1;
        Hq[h + 2] = h2;
        Hq[h + 3] = h3;
        Hq[h + 4] = h4;
        Hq[h + 5] = h5;
        Hq[h + 6] = h6;
        Hq[h + 7] = h7;
        Hq[h + 8] = h8;
        Di[s] = i0;
        Di[s + 1] = i1;
        Di[s + 2] = i2;
        Di[s + 3] = i3;
        Di[s + 4] = i4;
        Di[s + 5] = i5;
        sq[a] = ux;
        sq[a + 1] = uy;
        sq[a + 2] = uz;
        // J·Di and Hᵀ·Di
        const a0 = jxx * i0 + jxy * i1 + jxz * i2,
          a1 = jxx * i1 + jxy * i3 + jxz * i4,
          a2 = jxx * i2 + jxy * i4 + jxz * i5,
          a3 = jxy * i0 + jyy * i1 + jyz * i2,
          a4 = jxy * i1 + jyy * i3 + jyz * i4,
          a5 = jxy * i2 + jyy * i4 + jyz * i5,
          a6 = jxz * i0 + jyz * i1 + jzz * i2,
          a7 = jxz * i1 + jyz * i3 + jzz * i4,
          a8 = jxz * i2 + jyz * i4 + jzz * i5,
          b0 = h0 * i0 + h3 * i1 + h6 * i2,
          b1 = h0 * i1 + h3 * i3 + h6 * i4,
          b2 = h0 * i2 + h3 * i4 + h6 * i5,
          b3 = h1 * i0 + h4 * i1 + h7 * i2,
          b4 = h1 * i1 + h4 * i3 + h7 * i4,
          b5 = h1 * i2 + h4 * i4 + h7 * i5,
          b6 = h2 * i0 + h5 * i1 + h8 * i2,
          b7 = h2 * i1 + h5 * i3 + h8 * i4,
          b8 = h2 * i2 + h5 * i4 + h8 * i5;
        lx -= jxx * ux + jxy * uy + jxz * uz;
        ly -= jxy * ux + jyy * uy + jyz * uz;
        lz -= jxz * ux + jyz * uy + jzz * uz;
        fx -= h0 * ux + h3 * uy + h6 * uz;
        fy -= h1 * ux + h4 * uy + h7 * uz;
        fz -= h2 * ux + h5 * uy + h8 * uz;
        Mxx -= b0 * h0 + b1 * h3 + b2 * h6;
        Mxy -= b0 * h1 + b1 * h4 + b2 * h7;
        Mxz -= b0 * h2 + b1 * h5 + b2 * h8;
        Myy -= b3 * h1 + b4 * h4 + b5 * h7;
        Myz -= b3 * h2 + b4 * h5 + b5 * h8;
        Mzz -= b6 * h2 + b7 * h5 + b8 * h8;
        const g0 = h0 - (a0 * h0 + a1 * h3 + a2 * h6),
          g1 = h1 - (a0 * h1 + a1 * h4 + a2 * h7),
          g2 = h2 - (a0 * h2 + a1 * h5 + a2 * h8),
          g3 = h3 - (a3 * h0 + a4 * h3 + a5 * h6),
          g4 = h4 - (a3 * h1 + a4 * h4 + a5 * h7),
          g5 = h5 - (a3 * h2 + a4 * h5 + a5 * h8),
          g6 = h6 - (a6 * h0 + a7 * h3 + a8 * h6),
          g7 = h7 - (a6 * h1 + a7 * h4 + a8 * h7),
          g8 = h8 - (a6 * h2 + a7 * h5 + a8 * h8);
        h0 = g0;
        h1 = g1;
        h2 = g2;
        h3 = g3;
        h4 = g4;
        h5 = g5;
        h6 = g6;
        h7 = g7;
        h8 = g8;
        const q0 = jxx - (a0 * jxx + a1 * jxy + a2 * jxz),
          q1 = jxy - (a0 * jxy + a1 * jyy + a2 * jyz),
          q2 = jxz - (a0 * jxz + a1 * jyz + a2 * jzz),
          q3 = jyy - (a3 * jxy + a4 * jyy + a5 * jyz),
          q4 = jyz - (a3 * jxz + a4 * jyz + a5 * jzz),
          q5 = jzz - (a6 * jxz + a7 * jyz + a8 * jzz);
        jxx = q0;
        jxy = q1;
        jxz = q2;
        jyy = q3;
        jyz = q4;
        jzz = q5;
      }
      // --- on to the middle of the parent
      const p = j.a,
        P = p * 6,
        Q = p * 9,
        X = rp[a],
        Y = rp[a + 1],
        Z = rp[a + 2],
        e0 = h0 - Z * Mxy + Y * Mxz,
        e1 = h1 - Z * Myy + Y * Myz,
        e2 = h2 - Z * Myz + Y * Mzz,
        e3 = h3 + Z * Mxx - X * Mxz,
        e4 = h4 + Z * Mxy - X * Myz,
        e5 = h5 + Z * Mxz - X * Mzz,
        e6 = h6 - Y * Mxx + X * Mxy,
        e7 = h7 - Y * Mxy + X * Myy,
        e8 = h8 - Y * Mxz + X * Myz;
      J[P] += jxx + Y * h2 - Z * h1 - (e1 * Z - e2 * Y);
      J[P + 1] += jxy + Y * h5 - Z * h4 - (e2 * X - e0 * Z);
      J[P + 2] += jxz + Y * h8 - Z * h7 - (e0 * Y - e1 * X);
      J[P + 3] += jyy + Z * h3 - X * h5 - (e5 * X - e3 * Z);
      J[P + 4] += jyz + Z * h6 - X * h8 - (e3 * Y - e4 * X);
      J[P + 5] += jzz + X * h7 - Y * h6 - (e6 * Y - e7 * X);
      H[Q] += e0;
      H[Q + 1] += e1;
      H[Q + 2] += e2;
      H[Q + 3] += e3;
      H[Q + 4] += e4;
      H[Q + 5] += e5;
      H[Q + 6] += e6;
      H[Q + 7] += e7;
      H[Q + 8] += e8;
      M[P] += Mxx;
      M[P + 1] += Mxy;
      M[P + 2] += Mxz;
      M[P + 3] += Myy;
      M[P + 4] += Myz;
      M[P + 5] += Mzz;
      b[P] += lx + Y * fz - Z * fy;
      b[P + 1] += ly + Z * fx - X * fz;
      b[P + 2] += lz + X * fy - Y * fx;
      b[P + 3] += fx;
      b[P + 4] += fy;
      b[P + 5] += fz;
    }
    // the free ends of the trees: keep what is needed to answer again for the hands
    for (const r of this.roots) {
      const i = ord[r.from],
        s = i * 6,
        h = i * 9,
        A = M[s],
        B = M[s + 1],
        C = M[s + 2],
        D = M[s + 3],
        E = M[s + 4],
        G = M[s + 5],
        c0 = D * G - E * E,
        c1 = C * E - B * G,
        c2 = B * E - C * D,
        k = 1 / (A * c0 + B * c1 + C * c2),
        N = (r.Mi ??= new Float64Array(6)),
        S = (r.S ??= new Float64Array(9)),
        V = (r.V ??= new Float64Array(6));
      N[0] = c0 * k;
      N[1] = c1 * k;
      N[2] = c2 * k;
      N[3] = (A * G - C * C) * k;
      N[4] = (B * C - A * E) * k;
      N[5] = (A * D - B * B) * k;
      // S = H·M⁻¹
      for (let q = 0; q < 9; q += 3) {
        const x = H[h + q],
          y = H[h + q + 1],
          z = H[h + q + 2];
        S[q] = x * N[0] + y * N[1] + z * N[2];
        S[q + 1] = x * N[1] + y * N[3] + z * N[4];
        S[q + 2] = x * N[2] + y * N[4] + z * N[5];
      }
      const h0 = H[h],
        h1 = H[h + 1],
        h2 = H[h + 2],
        h3 = H[h + 3],
        h4 = H[h + 4],
        h5 = H[h + 5],
        h6 = H[h + 6],
        h7 = H[h + 7],
        h8 = H[h + 8],
        a0 = J[s] - (S[0] * h0 + S[1] * h1 + S[2] * h2),
        a1 = J[s + 1] - (S[0] * h3 + S[1] * h4 + S[2] * h5),
        a2 = J[s + 2] - (S[0] * h6 + S[1] * h7 + S[2] * h8),
        a3 = J[s + 3] - (S[3] * h3 + S[4] * h4 + S[5] * h5),
        a4 = J[s + 4] - (S[3] * h6 + S[4] * h7 + S[5] * h8),
        a5 = J[s + 5] - (S[6] * h6 + S[7] * h7 + S[8] * h8),
        d0 = a3 * a5 - a4 * a4,
        d1 = a2 * a4 - a1 * a5,
        d2 = a1 * a4 - a2 * a3,
        d = 1 / (a0 * d0 + a1 * d1 + a2 * d2);
      V[0] = d0 * d;
      V[1] = d1 * d;
      V[2] = d2 * d;
      V[3] = (a0 * a5 - a2 * a2) * d;
      V[4] = (a1 * a2 - a0 * a4) * d;
      V[5] = (a0 * a3 - a1 * a1) * d;
    }
  }
  /** The speed of the free end of a tree from its momentum: [turning, going]. */
  #root(r, b, s, out) {
    const { S, V, Mi: N } = r,
      f = b[s + 3],
      g = b[s + 4],
      k = b[s + 5],
      x = b[s] - (S[0] * f + S[1] * g + S[2] * k),
      y = b[s + 1] - (S[3] * f + S[4] * g + S[5] * k),
      z = b[s + 2] - (S[6] * f + S[7] * g + S[8] * k),
      wx = V[0] * x + V[1] * y + V[2] * z,
      wy = V[1] * x + V[3] * y + V[4] * z,
      wz = V[2] * x + V[4] * y + V[5] * z;
    out[0] = wx;
    out[1] = wy;
    out[2] = wz;
    // v = M⁻¹·b - Sᵀ·w
    out[3] = N[0] * f + N[1] * g + N[2] * k - (S[0] * wx + S[3] * wy + S[6] * wz);
    out[4] = N[1] * f + N[3] * g + N[4] * k - (S[1] * wx + S[4] * wy + S[7] * wz);
    out[5] = N[2] * f + N[4] * g + N[5] * k - (S[2] * wx + S[5] * wy + S[8] * wz);
  }
  /** From the pelvis back to the tips: now each part knows how fast it goes. */
  #outwards() {
    const { ord, up, b, vel, ang, rc, rp, Jq, Hq, Di, sq, ax, Ur, di, tau } = this,
      o6 = _o6;
    for (const r of this.roots) {
      const i = ord[r.from],
        a = i * 3;
      this.#root(r, b, i * 6, o6);
      ang[a] = o6[0];
      ang[a + 1] = o6[1];
      ang[a + 2] = o6[2];
      vel[a] = o6[3];
      vel[a + 1] = o6[4];
      vel[a + 2] = o6[5];
      for (let o = r.from + 1; o < r.to; o++) {
        const i = ord[o],
          j = up[i],
          a = i * 3,
          p = j.a * 3,
          s = i * 6,
          wx = ang[p],
          wy = ang[p + 1],
          wz = ang[p + 2],
          X = rp[a],
          Y = rp[a + 1],
          Z = rp[a + 2],
          vx = vel[p] + wy * Z - wz * Y,
          vy = vel[p + 1] + wz * X - wx * Z,
          vz = vel[p + 2] + wx * Y - wy * X;
        let ux = wx,
          uy = wy,
          uz = wz;
        if (j.type === HINGE) {
          const q = tau[i] - (Ur[s] * wx + Ur[s + 1] * wy + Ur[s + 2] * wz + Ur[s + 3] * vx + Ur[s + 4] * vy + Ur[s + 5] * vz) * di[i];
          ux += ax[a] * q;
          uy += ax[a + 1] * q;
          uz += ax[a + 2] * q;
          j.held = j.push !== 0 && (j.push - q) * j.push > 0;
        } else if (j.type === BALL) {
          const h = i * 9,
            x = Jq[s] * wx + Jq[s + 1] * wy + Jq[s + 2] * wz + Hq[h] * vx + Hq[h + 1] * vy + Hq[h + 2] * vz,
            y = Jq[s + 1] * wx + Jq[s + 3] * wy + Jq[s + 4] * wz + Hq[h + 3] * vx + Hq[h + 4] * vy + Hq[h + 5] * vz,
            z = Jq[s + 2] * wx + Jq[s + 4] * wy + Jq[s + 5] * wz + Hq[h + 6] * vx + Hq[h + 7] * vy + Hq[h + 8] * vz,
            dx = sq[a] - (Di[s] * x + Di[s + 1] * y + Di[s + 2] * z),
            dy = sq[a + 1] - (Di[s + 1] * x + Di[s + 3] * y + Di[s + 4] * z),
            dz = sq[a + 2] - (Di[s + 2] * x + Di[s + 4] * y + Di[s + 5] * z);
          ux += dx;
          uy += dy;
          uz += dz;
          const e = j.ends;
          if (e.length) {
            // how hard the joint is pressed against its end: this is what opens a binding
            let t = 0;
            for (let q = 0; q < e.length; q += 5) {
              const back = e[q + 4],
                p = back - (dx * e[q + 1] + dy * e[q + 2] + dz * e[q + 3]);
              j.held[e[q]] = p * back > 0 ? 1 : 0;
              t += p * p;
            }
            j.limitNm = (LIMIT * Math.sqrt(t)) / this.dt;
            e.length = 0;
          }
        }
        ang[a] = ux;
        ang[a + 1] = uy;
        ang[a + 2] = uz;
        const cx = rc[a],
          cy = rc[a + 1],
          cz = rc[a + 2];
        vel[a] = vx - uy * cz + uz * cy;
        vel[a + 1] = vy - uz * cx + ux * cz;
        vel[a + 2] = vz - ux * cy + uy * cx;
      }
    }
  }

  // ------------------------------------------------------------------ a hand on a ski
  /** Ties two bodies together at a point in the world. */
  grip(a, b, p1, p2) {
    const g = { a, b, l1: this.#local(a, p1), l2: this.#local(b, p2), N: 0 };
    this.grips.push(g);
    return g;
  }
  ungrip(g) {
    this.grips = this.grips.filter((q) => q !== g);
  }
  #local(i, p) {
    const { R, pos } = this,
      m = i * 9,
      x = p.x - pos[i * 3],
      y = p.y - pos[i * 3 + 1],
      z = p.z - pos[i * 3 + 2];
    return [R[m] * x + R[m + 3] * y + R[m + 6] * z, R[m + 1] * x + R[m + 4] * y + R[m + 7] * z, R[m + 2] * x + R[m + 5] * y + R[m + 8] * z];
  }
  /** What a push does to all bodies, with the tree as it was just solved. `q` holds the push and gets the speeds. */
  #answer(q, out) {
    const { ord, up, n, rc, rp, Jq, Hq, Di, ax, Ur, di } = this,
      u = _u;
    for (let o = n - 1; o >= 0; o--) {
      const i = ord[o],
        j = up[i];
      if (!j) continue;
      const s = i * 6,
        a = i * 3;
      let fx = q[s + 3],
        fy = q[s + 4],
        fz = q[s + 5],
        lx = q[s] - rc[a + 1] * fz + rc[a + 2] * fy,
        ly = q[s + 1] - rc[a + 2] * fx + rc[a] * fz,
        lz = q[s + 2] - rc[a] * fy + rc[a + 1] * fx;
      if (j.type === HINGE) {
        const t = (ax[a] * lx + ax[a + 1] * ly + ax[a + 2] * lz) * di[i];
        u[a] = t;
        lx -= Ur[s] * t;
        ly -= Ur[s + 1] * t;
        lz -= Ur[s + 2] * t;
        fx -= Ur[s + 3] * t;
        fy -= Ur[s + 4] * t;
        fz -= Ur[s + 5] * t;
      } else if (j.type === BALL) {
        const h = i * 9,
          x = Di[s] * lx + Di[s + 1] * ly + Di[s + 2] * lz,
          y = Di[s + 1] * lx + Di[s + 3] * ly + Di[s + 4] * lz,
          z = Di[s + 2] * lx + Di[s + 4] * ly + Di[s + 5] * lz;
        u[a] = x;
        u[a + 1] = y;
        u[a + 2] = z;
        lx -= Jq[s] * x + Jq[s + 1] * y + Jq[s + 2] * z;
        ly -= Jq[s + 1] * x + Jq[s + 3] * y + Jq[s + 4] * z;
        lz -= Jq[s + 2] * x + Jq[s + 4] * y + Jq[s + 5] * z;
        fx -= Hq[h] * x + Hq[h + 3] * y + Hq[h + 6] * z;
        fy -= Hq[h + 1] * x + Hq[h + 4] * y + Hq[h + 7] * z;
        fz -= Hq[h + 2] * x + Hq[h + 5] * y + Hq[h + 8] * z;
      }
      const P = j.a * 6;
      q[P] += lx + rp[a + 1] * fz - rp[a + 2] * fy;
      q[P + 1] += ly + rp[a + 2] * fx - rp[a] * fz;
      q[P + 2] += lz + rp[a] * fy - rp[a + 1] * fx;
      q[P + 3] += fx;
      q[P + 4] += fy;
      q[P + 5] += fz;
    }
    for (const r of this.roots) {
      const i = ord[r.from];
      this.#root(r, q, i * 6, _o6);
      out.set(_o6, i * 6);
      for (let o = r.from + 1; o < r.to; o++) {
        const i = ord[o],
          j = up[i],
          a = i * 3,
          s = i * 6,
          P = j.a * 6,
          wx = out[P],
          wy = out[P + 1],
          wz = out[P + 2],
          vx = out[P + 3] + wy * rp[a + 2] - wz * rp[a + 1],
          vy = out[P + 4] + wz * rp[a] - wx * rp[a + 2],
          vz = out[P + 5] + wx * rp[a + 1] - wy * rp[a];
        let ux = wx,
          uy = wy,
          uz = wz;
        if (j.type === HINGE) {
          const t = u[a] - (Ur[s] * wx + Ur[s + 1] * wy + Ur[s + 2] * wz + Ur[s + 3] * vx + Ur[s + 4] * vy + Ur[s + 5] * vz) * di[i];
          ux += ax[a] * t;
          uy += ax[a + 1] * t;
          uz += ax[a + 2] * t;
        } else if (j.type === BALL) {
          const h = i * 9,
            x = Jq[s] * wx + Jq[s + 1] * wy + Jq[s + 2] * wz + Hq[h] * vx + Hq[h + 1] * vy + Hq[h + 2] * vz,
            y = Jq[s + 1] * wx + Jq[s + 3] * wy + Jq[s + 4] * wz + Hq[h + 3] * vx + Hq[h + 4] * vy + Hq[h + 5] * vz,
            z = Jq[s + 2] * wx + Jq[s + 4] * wy + Jq[s + 5] * wz + Hq[h + 6] * vx + Hq[h + 7] * vy + Hq[h + 8] * vz;
          ux += u[a] - (Di[s] * x + Di[s + 1] * y + Di[s + 2] * z);
          uy += u[a + 1] - (Di[s + 1] * x + Di[s + 3] * y + Di[s + 4] * z);
          uz += u[a + 2] - (Di[s + 2] * x + Di[s + 4] * y + Di[s + 5] * z);
        }
        out[s] = ux;
        out[s + 1] = uy;
        out[s + 2] = uz;
        out[s + 3] = vx - uy * rc[a + 2] + uz * rc[a + 1];
        out[s + 4] = vy - uz * rc[a] + ux * rc[a + 2];
        out[s + 5] = vz - ux * rc[a + 1] + uy * rc[a];
      }
    }
  }
  #grips(dt) {
    const { grips, R, pos, vel, ang, resp, qb, n } = this;
    grips.forEach((g, k) => {
      const at = (i, l) => {
        const m = i * 9;
        return [0, 3, 6].map((q) => R[m + q] * l[0] + R[m + q + 1] * l[1] + R[m + q + 2] * l[2]);
      };
      g.r1 = at(g.a, g.l1);
      g.r2 = at(g.b, g.l2);
      g.err = [0, 1, 2].map((q) => pos[g.b * 3 + q] + g.r2[q] - pos[g.a * 3 + q] - g.r1[q]);
      const A = [];
      for (let q = 0; q < 3; q++) {
        qb.fill(0);
        for (const [i, r, s] of [
          [g.a, g.r1, 1],
          [g.b, g.r2, -1],
        ]) {
          const f = [0, 0, 0];
          f[q] = s;
          const o = i * 6;
          qb[o] += r[1] * f[2] - r[2] * f[1];
          qb[o + 1] += r[2] * f[0] - r[0] * f[2];
          qb[o + 2] += r[0] * f[1] - r[1] * f[0];
          qb[o + 3 + q] += s;
        }
        const out = resp[k * 3 + q];
        this.#answer(qb, out);
        const w = this.#gap(g, (i, c) => out[i * 6 + c]);
        A.push(w);
      }
      g.A = A;
      g.sum = [0, 0, 0];
    });
    for (let it = 0; it < (grips.length > 1 ? 6 : 1); it++)
      grips.forEach((g, k) => {
        // how fast hand and ski part, and the pull that stops it and closes the gap
        const w = this.#gap(g, (i, c) => (c < 3 ? ang[i * 3 + c] : vel[i * 3 + c - 3])),
          rhs = w.map((x, q) => -x + (BETA / dt) * g.err[q]),
          l = solve(g.A, rhs);
        for (let q = 0; q < 3; q++) {
          g.sum[q] += l[q];
          const out = resp[k * 3 + q],
            c = l[q];
          for (let i = 0; i < n; i++) {
            const a = i * 3,
              s = i * 6;
            ang[a] += out[s] * c;
            ang[a + 1] += out[s + 1] * c;
            ang[a + 2] += out[s + 2] * c;
            vel[a] += out[s + 3] * c;
            vel[a + 1] += out[s + 4] * c;
            vel[a + 2] += out[s + 5] * c;
          }
        }
      });
    for (const g of grips) g.N = Math.hypot(...g.sum) / dt;
  }
  /** Speed of the hand past the ski. `get(i, c)`: turning in 0-2, going in 3-5. */
  #gap(g, get) {
    const at = (i, r) => {
        const x = get(i, 0),
          y = get(i, 1),
          z = get(i, 2);
        return [get(i, 3) + y * r[2] - z * r[1], get(i, 4) + z * r[0] - x * r[2], get(i, 5) + x * r[1] - y * r[0]];
      },
      a = at(g.a, g.r1),
      b = at(g.b, g.r2);
    return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  }

  // ------------------------------------------------------------------ moving
  #move(dt) {
    const { ord, up, pos, rot, vel, ang, mass, R, Iw, Ib } = this,
      h = dt / 2;
    for (const r of this.roots) {
      let cx = 0,
        cy = 0,
        cz = 0;
      for (let o = r.from; o < r.to; o++) {
        const i = ord[o],
          a = i * 3,
          e = i * 4,
          m9 = i * 9,
          j = up[i],
          m = mass[i],
          x0 = pos[a] + vel[a] * dt,
          y0 = pos[a + 1] + vel[a + 1] * dt,
          z0 = pos[a + 2] + vel[a + 2] * dt;
        let qx, qy, qz, qw;
        if (j?.type === FIXED) {
          const f = j.a * 4;
          qx = rot[f];
          qy = rot[f + 1];
          qz = rot[f + 2];
          qw = rot[f + 3];
        } else {
          const x = ang[a] * h,
            y = ang[a + 1] * h,
            z = ang[a + 2] * h,
            w = 1 - (x * x + y * y + z * z) / 6, // sin(t)/t
            c = 1 - (x * x + y * y + z * z) / 2,
            X = x * w,
            Y = y * w,
            Z = z * w,
            A = rot[e],
            B = rot[e + 1],
            C = rot[e + 2],
            D = rot[e + 3];
          qx = c * A + X * D + Y * C - Z * B;
          qy = c * B - X * C + Y * D + Z * A;
          qz = c * C + X * B - Y * A + Z * D;
          qw = c * D - X * A - Y * B - Z * C;
          if (j?.type === HINGE) {
            // only the turn round the hinge may differ from the parent
            const f = j.a * 4,
              u = rot[f],
              v = rot[f + 1],
              w = rot[f + 2],
              t = rot[f + 3];
            let s = t * qx - u * qw - v * qz + w * qy,
              k = t * qw + u * qx + v * qy + w * qz;
            const l = 1 / Math.sqrt(s * s + k * k);
            s *= l;
            k *= l;
            qx = t * s + u * k;
            qy = v * k + w * s;
            qz = w * k - v * s;
            qw = t * k - u * s;
          }
          const l = 1 / Math.sqrt(qx * qx + qy * qy + qz * qz + qw * qw);
          qx *= l;
          qy *= l;
          qz *= l;
          qw *= l;
        }
        rot[e] = qx;
        rot[e + 1] = qy;
        rot[e + 2] = qz;
        rot[e + 3] = qw;
        const a0 = 1 - 2 * (qy * qy + qz * qz),
          a1 = 2 * (qx * qy - qz * qw),
          a2 = 2 * (qx * qz + qy * qw),
          a3 = 2 * (qx * qy + qz * qw),
          a4 = 1 - 2 * (qx * qx + qz * qz),
          a5 = 2 * (qy * qz - qx * qw),
          a6 = 2 * (qx * qz - qy * qw),
          a7 = 2 * (qy * qz + qx * qw),
          a8 = 1 - 2 * (qx * qx + qy * qy),
          I = Ib[a],
          J = Ib[a + 1],
          K = Ib[a + 2],
          s = i * 6;
        R[m9] = a0;
        R[m9 + 1] = a1;
        R[m9 + 2] = a2;
        R[m9 + 3] = a3;
        R[m9 + 4] = a4;
        R[m9 + 5] = a5;
        R[m9 + 6] = a6;
        R[m9 + 7] = a7;
        R[m9 + 8] = a8;
        Iw[s] = a0 * a0 * I + a1 * a1 * J + a2 * a2 * K;
        Iw[s + 1] = a0 * a3 * I + a1 * a4 * J + a2 * a5 * K;
        Iw[s + 2] = a0 * a6 * I + a1 * a7 * J + a2 * a8 * K;
        Iw[s + 3] = a3 * a3 * I + a4 * a4 * J + a5 * a5 * K;
        Iw[s + 4] = a3 * a6 * I + a4 * a7 * J + a5 * a8 * K;
        Iw[s + 5] = a6 * a6 * I + a7 * a7 * J + a8 * a8 * K;
        let x = x0,
          y = y0,
          z = z0;
        if (j) {
          // the joint decides where the body is, so nothing can come apart
          const p = j.a * 3,
            l = j.a * 9,
            p1 = j.p1,
            p2 = j.p2,
            x1 = p1[0],
            y1 = p1[1],
            z1 = p1[2],
            x2 = p2[0],
            y2 = p2[1],
            z2 = p2[2];
          x = pos[p] + R[l] * x1 + R[l + 1] * y1 + R[l + 2] * z1 - a0 * x2 - a1 * y2 - a2 * z2;
          y = pos[p + 1] + R[l + 3] * x1 + R[l + 4] * y1 + R[l + 5] * z1 - a3 * x2 - a4 * y2 - a5 * z2;
          z = pos[p + 2] + R[l + 6] * x1 + R[l + 7] * y1 + R[l + 8] * z1 - a6 * x2 - a7 * y2 - a8 * z2;
          cx += (x0 - x) * m;
          cy += (y0 - y) * m;
          cz += (z0 - z) * m;
        }
        pos[a] = x;
        pos[a + 1] = y;
        pos[a + 2] = z;
      }
      // the common center of mass stays on its own path
      cx /= r.m;
      cy /= r.m;
      cz /= r.m;
      for (let o = r.from; o < r.to; o++) {
        const a = ord[o] * 3;
        pos[a] += cx;
        pos[a + 1] += cy;
        pos[a + 2] += cz;
      }
    }
  }

  // ------------------------------------------------------------------ bumping into things
  #push(i, px, py, pz, nx, ny, nz, pen, mu, dt, k, share = 1) {
    const { pos, vel, ang, F, T, mass } = this,
      a = i * 3,
      x = px - pos[a],
      y = py - pos[a + 1],
      z = pz - pos[a + 2],
      vx = vel[a] + ang[a + 1] * z - ang[a + 2] * y,
      vy = vel[a + 1] + ang[a + 2] * x - ang[a] * z,
      vz = vel[a + 2] + ang[a] * y - ang[a + 1] * x,
      vn = vx * nx + vy * ny + vz * nz,
      top = (0.3 * mass[i] * share) / dt,
      N = Math.min(9000, k * pen * (1 + 12 * pen) - Math.min(500, top) * vn);
    if (N <= 0) return;
    const tx = vx - vn * nx,
      ty = vy - vn * ny,
      tz = vz - vn * nz,
      vt = Math.sqrt(tx * tx + ty * ty + tz * tz),
      f = vt > 1e-6 ? Math.min(mu * N, top * vt) / vt : 0,
      gx = N * nx - f * tx,
      gy = N * ny - f * ty,
      gz = N * nz - f * tz;
    F[a] += gx;
    F[a + 1] += gy;
    F[a + 2] += gz;
    T[a] += y * gz - z * gy;
    T[a + 1] += z * gx - x * gz;
    T[a + 2] += x * gy - y * gx;
  }
  #bumps(dt) {
    const { balls, R, pos, terrain } = this;
    if (terrain) {
      const X = pos[0],
        Z = pos[2],
        S = _s;
      // The snow is looked up at each ball only when the ground below the body is close
      this.tick = ((this.tick ?? 0) + 1) & 7;
      if (this.tick === 0 || !(this.clearance > -1e9)) this.clearance = pos[1] - terrain.height(X, Z);
      const low = this.clearance < 1.6,
        trees = terrain.obstacles;
      let rails = null;
      if (low || this.clearance < 4) {
        const all = terrain.rails;
        for (let k = 0; k < all.length; k++) {
          const r = all[k];
          if (-Z > r.smin - 2 && -Z < r.smax + 2 && X > r.xmin - 2 && X < r.xmax + 2) (rails ??= []).push(r);
        }
      }
      let tree = null;
      if (this.tick === 0) {
        this.trees = null;
        for (const o of trees) if (Math.abs(o.z - Z) < 4 && Math.abs(o.x - X) < 4) (this.trees ??= []).push(o);
      }
      tree = this.trees;
      if (low || rails || tree)
        for (let k = 0; k < balls.length; k++) {
          const q = balls[k];
          if (!rails && !tree && q.skip > 0) {
            q.skip--;
            continue;
          }
          const i = q.i,
            a = i * 3,
            m = i * 9,
            x = pos[a] + R[m] * q.x + R[m + 1] * q.y,
            y = pos[a + 1] + R[m + 3] * q.x + R[m + 4] * q.y,
            z = pos[a + 2] + R[m + 6] * q.x + R[m + 7] * q.y,
            r = q.r;
          if (low) {
            // `skip`: how many steps this ball surely stays clear of the snow
            if (q.skip > 0) q.skip--;
            else {
              const gap = y - r - terrain.height(x, z);
              if (gap < 0) {
                terrain.sample(x, z, S);
                const pen = r - (y - S.h) * S.ny;
                if (pen > 0) this.#push(i, x - S.nx * r, y - S.ny * r, z - S.nz * r, S.nx, S.ny, S.nz, pen, q.mu, dt, 26000);
              } else q.skip = Math.min(20, Math.floor(gap / 0.06));
            }
          }
          if (rails && !q.free) for (const l of rails) this.#rail(l, q, i, x, y, z, r, dt);
          if (tree)
            for (const o of tree) {
              const dx = x - o.x,
                dz = z - o.z,
                d = Math.hypot(dx, dz),
                pen = o.r + r - d;
              if (pen > 0 && y < o.y + o.h && d > 1e-6) this.#push(i, x - (dx / d) * r, y, z - (dz / d) * r, dx / d, 0, dz / d, pen, 0.35, dt, 26000);
            }
        }
    }
    const { pairs } = this;
    for (let k = 0; k < pairs.length; k++) this.#pair(pairs[k][0], pairs[k][1], dt);
  }
  /** A rail is a row of hard boxes, a little under the line that the skis run on. */
  #rail(l, q, i, x, y, z, r, dt) {
    const hy = l.tube ? l.hw : 0.08,
      under = (l.tube ? l.hw : 0.09) + 0.012;
    for (const s of l.seg) {
      const X = x - s.ax,
        Y = y - s.ay,
        Z = z - s.az,
        t = X * s.dx + Y * s.dy + Z * s.dz;
      if (t < -r || t > s.l + r) continue;
      const hd = Math.sqrt(s.dx * s.dx + s.dz * s.dz),
        ux = -s.dz / hd,
        uz = s.dx / hd, // across
        c = X * ux + Z * uz,
        nx = (-s.dx * s.dy) / hd,
        ny = hd,
        nz = (-s.dz * s.dy) / hd,
        u = X * nx + Y * ny + Z * nz + under,
        ac = Math.abs(c) - l.hw,
        au = Math.abs(u) - hy;
      if (ac > r || au > r) continue;
      let px, py;
      if (ac > 0 && au > 0) {
        const d = Math.hypot(ac, au);
        if (d > r) continue;
        px = (ac / d) * Math.sign(c);
        py = (au / d) * Math.sign(u);
        this.#box(i, x, y, z, r, r - d, px, py, ux, uz, nx, ny, nz, dt);
      } else if (ac > au) this.#box(i, x, y, z, r, r - ac, Math.sign(c), 0, ux, uz, nx, ny, nz, dt);
      else this.#box(i, x, y, z, r, r - au, 0, Math.sign(u), ux, uz, nx, ny, nz, dt);
      return;
    }
  }
  #box(i, x, y, z, r, pen, a, b, ux, uz, nx, ny, nz, dt) {
    const X = ux * a + nx * b,
      Y = ny * b,
      Z = uz * a + nz * b;
    this.#push(i, x - X * r, y - Y * r, z - Z * r, X, Y, Z, Math.min(pen, 0.15), 0.2, dt, 26000);
  }
  /** Shins and feet that stand on a rail go through it, see `#benFri` in rider.js. */
  lag(b, layer) {
    for (const q of this.balls) if (q.i === b.i) q.free = layer === LAYER.SKINNEBEN;
  }
  /** Two parts of the body as thick rods. */
  #pair(i, j, dt) {
    const { rods, R, pos } = this,
      A = rods[i],
      B = rods[j],
      a = i * 3,
      b = j * 3,
      m = i * 9,
      l = j * 9,
      rx = pos[a] - pos[b],
      ry = pos[a + 1] - pos[b + 1],
      rz = pos[a + 2] - pos[b + 2],
      lim = A.r + B.r,
      far = lim + A.x + A.y + B.x + B.y;
    if (rx * rx + ry * ry + rz * rz > far * far) return;
    const ux = R[m] * A.x + R[m + 1] * A.y,
      uy = R[m + 3] * A.x + R[m + 4] * A.y,
      uz = R[m + 6] * A.x + R[m + 7] * A.y,
      vx = R[l] * B.x + R[l + 1] * B.y,
      vy = R[l + 3] * B.x + R[l + 4] * B.y,
      vz = R[l + 6] * B.x + R[l + 7] * B.y,
      uu = ux * ux + uy * uy + uz * uz,
      vv = vx * vx + vy * vy + vz * vz,
      uv = ux * vx + uy * vy + uz * vz,
      ur = ux * rx + uy * ry + uz * rz,
      vr = vx * rx + vy * ry + vz * rz,
      d = uu * vv - uv * uv,
      one = (x) => (x < -1 ? -1 : x > 1 ? 1 : x);
    let s = d > 1e-9 ? one((uv * vr - vv * ur) / d) : 0;
    const t = vv > 1e-9 ? one((uv * s + vr) / vv) : 0;
    if (uu > 1e-9) s = one((uv * t - ur) / uu);
    const px = pos[a] + ux * s,
      py = pos[a + 1] + uy * s,
      pz = pos[a + 2] + uz * s,
      qx = pos[b] + vx * t,
      qy = pos[b + 1] + vy * t,
      qz = pos[b + 2] + vz * t,
      dx = px - qx,
      dy = py - qy,
      dz = pz - qz,
      dd = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dd >= lim || dd < 1e-6) return;
    const nx = dx / dd,
      ny = dy / dd,
      nz = dz / dd,
      { vel, ang, F, T, mass } = this,
      cx = qx + nx * B.r - pos[a],
      cy = qy + ny * B.r - pos[a + 1],
      cz = qz + nz * B.r - pos[a + 2],
      ex = qx + nx * B.r - pos[b],
      ey = qy + ny * B.r - pos[b + 1],
      ez = qz + nz * B.r - pos[b + 2],
      wx = vel[a] + ang[a + 1] * cz - ang[a + 2] * cy - vel[b] - ang[b + 1] * ez + ang[b + 2] * ey,
      wy = vel[a + 1] + ang[a + 2] * cx - ang[a] * cz - vel[b + 1] - ang[b + 2] * ex + ang[b] * ez,
      wz = vel[a + 2] + ang[a] * cy - ang[a + 1] * cx - vel[b + 2] - ang[b] * ey + ang[b + 1] * ex,
      N = Math.min(4000, 12000 * (lim - dd) - ((0.15 * Math.min(mass[i], mass[j])) / dt) * (wx * nx + wy * ny + wz * nz));
    if (N <= 0) return;
    const gx = nx * N,
      gy = ny * N,
      gz = nz * N;
    F[a] += gx;
    F[a + 1] += gy;
    F[a + 2] += gz;
    T[a] += cy * gz - cz * gy;
    T[a + 1] += cz * gx - cx * gz;
    T[a + 2] += cx * gy - cy * gx;
    F[b] -= gx;
    F[b + 1] -= gy;
    F[b + 2] -= gz;
    T[b] -= ey * gz - ez * gy;
    T[b + 1] -= ez * gx - ex * gz;
    T[b + 2] -= ex * gy - ey * gx;
  }
}

const _o6 = new Float64Array(6),
  _u = new Float64Array(128),
  _s = {};
/** Solves three equations. The columns of the matrix are in `A`. */
function solve(A, b) {
  const [[a, d, g], [e, f, h], [i, j, k]] = A,
    c0 = f * k - h * j,
    c1 = h * i - e * k,
    c2 = e * j - f * i,
    det = a * c0 + d * c1 + g * c2,
    s = Math.abs(det) > 1e-18 ? 1 / det : 0;
  // columns (a d g), (e f h), (i j k): x = Σ cofactors
  return [
    (b[0] * c0 + b[1] * c1 + b[2] * c2) * s,
    (b[0] * (g * j - d * k) + b[1] * (a * k - g * i) + b[2] * (d * i - a * j)) * s,
    (b[0] * (d * h - g * f) + b[1] * (g * e - a * h) + b[2] * (a * f - d * e)) * s,
  ];
}
