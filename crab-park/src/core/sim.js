import { Quaternion, Vector3 } from 'three';
import { BODY, BOARDS, GRABS, SKIS, STANCE, defaults } from './config.js';
import { Controller, emptyInput } from './controller.js';
import { Physics } from './physics.js';
import { AY, DEG, clamp } from './math.js';
import { Rider } from './rider.js';
import { rolig } from './rolig.js';
import { DEFAULT_MAP, Terrain } from './terrain.js';
import { TrickTracker } from './tricks.js';

/** The phone's JavaScript has no structuredClone. */
const copy = (o) => JSON.parse(JSON.stringify(o));

/**
 * Steps a second of the physics. The original always takes the fine ones. Here a phone has to do all of it without a compiler, so it takes
 * half as many while he just glides or flies, and the fine ones where it matters: on rails, in landings, in throws and under heavy load.
 */
export const HZ = 480,
  DT = 1 / HZ,
  CTRL = 4;

export const defaultRider = (gear = 'ski') => ({
  gear,
  body: { ...BODY },
  stance: copy(STANCE),
  shape: { ...(gear === 'ski' ? SKIS.park : BOARDS.twin) },
  grabs: copy(GRABS),
});

/** Hele simuleringen: bane, rytter, styring og hændelser. Ingen grafik; kører ens i Node og i browseren. */
export class Sim {
  constructor({ map = DEFAULT_MAP, rider = defaultRider(), tweaks = defaults() } = {}) {
    this.tw = tweaks;
    this.input = emptyInput();
    this.events = [];
    this.acc = 0;
    this.tickN = 0;
    this.time = 0;
    this.terrain = new Terrain(map);
    this.phys = new Physics(this.terrain);
    this.setRider(rider, false);
    this.spawn = map.spawns[0];
    this.respawn();
  }
  setMap(map) {
    this.terrain.load(map);
    this.spawn = map.spawns[0];
    this.respawn();
  }
  setRider(cfg, keep = true) {
    const s = this.rider ? this.marker() : null;
    this.rider = new Rider(this.phys, this.terrain, cfg);
    this.ctrl = new Controller(this.rider, this.terrain, this.tw);
    this.ctrl.event = (type, d) => this.emit(type, d);
    this.tricks = new TrickTracker(this);
    if (keep && s) this.respawn(s);
  }
  emit(type, d = {}) {
    this.events.push({ type, t: this.time, ...d });
  }
  /** Henter og tømmer hændelser siden sidst. */
  drain() {
    const e = this.events;
    this.events = [];
    return e;
  }

  /** Et startpunkt ud fra hvor rytteren er nu. `fart` er tallet på speedometeret i m/s, også når tyngden er ændret. */
  marker() {
    const p = this.rider.feet,
      v = this.ctrl.travel;
    return { navn: 'Marker', x: p.x, s: -p.z, yaw: Math.atan2(v.x, -v.z) / DEG, fart: this.ctrl.speed };
  }

  respawn(sp = this.spawn) {
    this.tickN = this.left = 0; // styringen skal køre før første fysikskridt
    this.spawn = sp;
    const c = this.ctrl,
      r = this.rider,
      S = {},
      x = sp.x,
      z = -sp.s;
    this.terrain.sample(x, z, S);
    const n = new Vector3(S.nx, S.ny, S.nz),
      yaw = -(sp.yaw || 0) * DEG,
      f = new Vector3(0, 0, -1).applyAxisAngle(AY, yaw);
    f.addScaledVector(n, -f.dot(n)).normalize();
    const rx = new Vector3().crossVectors(f, n),
      M = new Quaternion().setFromRotationMatrix(_m.makeBasis(rx, n, f.clone().negate()));
    if (r.gear === 'board') M.multiply(new Quaternion().setFromAxisAngle(AY, -r.boardYaw));
    this.tw && this.phys.setGravity(this.tw.gravity);
    c.reset();
    c.n.copy(n);
    c.f.copy(f);
    c.travel.copy(f);
    c.right.copy(rx);
    c.aDes.copy(n);
    c.dc.copy(n);
    if (r.gear === 'board') {
      c.dF = { x: -Math.sin(r.boardYaw), f: 0 };
    }
    // Farten passer til hoppene ved jordens tyngde. Ved anden tyngde følger den med, så svævet får samme form, bare langsommere eller hurtigere.
    // Et mærke har i stedet sin egen `fart`, som gælder præcis.
    const v = f.clone().multiplyScalar(sp.fart ?? (sp.v || 0) * Math.sqrt(this.tw.gravity / 9.81));
    const inp = emptyInput();
    r.pose.P.set(0, 0.95, 0.05);
    for (const [i, fo] of c.p.foot.entries()) {
      fo.p.set(r.footLocal[i].x, 0, 0);
      fo.q.setFromAxisAngle(AY, r.footLocal[i].yaw);
    }
    c.p.pelvis.setFromAxisAngle(_x, -0.3);
    c.p.spine.setFromAxisAngle(_x, -0.28);
    c.p.hand[0].copy(c.handS[0]);
    c.p.hand[1].copy(c.handS[1]);
    r.pose.solve(c.p, 8);
    const pow = this.terrain.powder(x, z);
    const at = new Vector3(x, S.h + 0.004 + pow * 0.6, z);
    r.place(r.pose, at, M, v);
    // Lad styringen finde sin hvilestilling uden at tiden går, og sæt kroppen i netop den, så starten er i ro.
    const stil = (M, at) => {
      r.Fn = r.total * this.tw.gravity;
      r.Fc.copy(n).multiplyScalar(r.Fn);
      for (let q = 0; q < 60; q++) c.tick(1 / 120, inp);
      c.balI = c.phiI = c.errT = 0;
      r.place(r.pose, at, M, v);
    };
    if (sp.fart === undefined) for (let k = 0; k < 3; k++) stil(M, at);
    else rolig(this, stil, M, at.setY(S.h), v, n, f, rx);
    this.events = this.events.filter((e) => e.type === 'spawn');
    this.acc = 0;
    this.tricks.reset();
    this.input = inp;
    this.emit('spawn');
  }

  /** Ét fysikskridt. */
  step() {
    const r = this.rider,
      c = this.ctrl;
    r.read();
    r.momentum();
    const tick = !this.left;
    if (tick) {
      this.left = this.fine || this.#delicate() ? CTRL : CTRL / 2;
      this.dt = CTRL / HZ / this.left;
    }
    const dt = this.dt;
    this.left--;
    r.contactForces(dt, this.tw);
    if (tick) {
      c.tick(DT * CTRL, this.input);
      this.tricks.tick(DT * CTRL);
      if (!c.crashed) this.#obstacles();
      else this.#crashStep();
      if ((this.tickN++ & 15) === 0) this.phys.setGravity(this.tw.gravity);
    }
    c.assist(dt);
    this.phys.step(dt);
    this.time += dt;
  }
  /** Does the next moment need the fine steps? */
  #delicate() {
    const r = this.rider,
      c = this.ctrl;
    if (c.crashed) return false;
    if (r.Fn > 1.35 * r.total * this.tw.gravity || c.throwing || r.railN > 0 || r.grab[0] || r.grab[1] || c.reach[0] > 0 || c.reach[1] > 0 || c.fold > 0.25) return true;
    const h = Math.min(r.skis[0].high, r.skis[r.skis.length - 1].high);
    if (h > 0.12 && h < 0.45 - 0.09 * r.vcom.y) return true;
    if (h > 3) return false;
    const s = -r.com.z,
      { x } = r.com;
    for (const l of this.terrain.rails) if (s > l.smin - 2 && s < l.smax + 1.5 && x > l.xmin - 1.4 && x < l.xmax + 1.4) return true;
    return false;
  }
  /** Rammer kroppen et træ eller en mast med fart på, er turen slut. Selve sammenstødet klarer physics.js. */
  #obstacles() {
    const r = this.rider,
      c = this.ctrl;
    if (c.speed < 3 || Math.abs(r.com.x) < this.terrain.half - 5) return;
    for (const o of this.terrain.obstacles) {
      const dz = o.z - r.com.z;
      if (dz > 1 || dz < -1) continue;
      if (Math.hypot(o.x - r.com.x, dz) < o.r + 0.3 && r.com.y < o.y + o.h) return c.crash(o.navn);
    }
  }
  #crashStep() {
    const r = this.rider,
      c = this.ctrl;
    if (c.relChecked === c.crashT) return;
    if (c.crashT < 0.6 && c.crashT > 0.02)
      for (let i = 0; i < r.skis.length; i++) {
        const s = r.skis[i];
        if (s.released || r.gear === 'board') continue;
        const f = r.joints[i ? 'ankleR' : 'ankleL'].c.limitNm;
        if (f > 260 && c.speed > 5) if (r.release(i)) this.emit('release', { ski: i });
      }
  }

  /** Kører `dt` sekunders virkelig tid i faste skridt. Returnerer antal skridt. */
  advance(dt, input) {
    if (input) this.input = input;
    this.acc += Math.min(dt, 0.1) * (this.tw.timeScale ?? 1);
    let n = 0;
    // a step is taken when its whole time has gone by, and how long it is, is known only after the last one
    for (;;) {
      const next = this.left ? this.dt : CTRL / HZ / 2;
      if (this.acc < next) break;
      this.step();
      this.acc -= this.dt;
      n++;
    }
    return n;
  }
  /** Tilstand til replay/grafik: alle kroppe som [x,y,z,qx,qy,qz,qw]. */
  snapshot(out) {
    const r = this.rider;
    r.read();
    const o = out ?? new Float32Array(r.n * 7);
    for (let i = 0; i < r.n; i++) {
      o[i * 7] = r.pos[i * 3];
      o[i * 7 + 1] = r.pos[i * 3 + 1];
      o[i * 7 + 2] = r.pos[i * 3 + 2];
      o[i * 7 + 3] = r.rot[i * 4];
      o[i * 7 + 4] = r.rot[i * 4 + 1];
      o[i * 7 + 5] = r.rot[i * 4 + 2];
      o[i * 7 + 6] = r.rot[i * 4 + 3];
    }
    return o;
  }
}
import { Matrix4 } from 'three';
const _m = new Matrix4(),
  _x = new Vector3(1, 0, 0);
export { clamp };
