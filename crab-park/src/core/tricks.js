import { Vector3 } from 'three';
import { DEG } from './math.js';

const V = () => new Vector3();
/** Måler hvad kroppen faktisk gjorde i luften og på rails, og sætter navn på bagefter. Styrer intet. */
export class TrickTracker {
  constructor(sim) {
    this.sim = sim;
    this.score = 0;
    this.best = 0;
    this.log = [];
    this.reset();
  }
  reset() {
    this.air = null;
    this.railRun = null;
    this.but = null;
    this.last = null;
    this.combo = [];
    this.pend = null;
  }

  tick(dt) {
    const c = this.sim.ctrl,
      r = this.sim.rider;
    if (c.crashed) {
      if (this.air || this.railRun || this.pend || this.but) this.#fail();
      return;
    }
    // rail
    if (c.onRail && c.rail) {
      if (!this.railRun) this.railRun = { rail: c.rail.rail, s0: c.rail.s, s1: c.rail.s, t: 0, ang: 0, n: 0, pres: 0 };
      const q = this.railRun;
      if (q.rail === c.rail.rail) {
        q.s0 = Math.min(q.s0, c.rail.s);
        q.s1 = Math.max(q.s1, c.rail.s);
      }
      q.t += dt;
      q.ang += c.railAng < 9 ? c.railAng : 0;
      q.n++;
      this.tvaers = this.#tvaers();
      const l = this.#loeft(true);
      if (Math.abs(l) > 0.05 && c.butter.w > 0.15) q.pres += Math.sign(l) * dt;
    } else if (this.railRun && c.railT > 0.12) this.#endRail();
    this.#butter(dt);
    if (!c.grounded) {
      if (!this.air)
        this.air = {
          t: 0,
          fra: !!this.railRun && this.tvaers, // forlod han et rail på tværs?
          but: this.but && this.but.ned < 0.15 && this.but.t > 0.14 && this.but.max > 0.1 ? this.but : null, // sendt af sted fra snuden eller halen
          spin: 0,
          flip: 0,
          tot: 0,
          L0: r.L.clone(),
          Lmin: Infinity,
          Lmax: 0,
          Lerr: 0,
          p0: r.com.clone(),
          v0: r.vcom.clone(),
          f: c.travel.clone().setY(0).normalize(),
          up0: r.com.y,
          top: r.com.y,
          grabs: [],
          inv: 0,
          lang: 0, // så længe var kroppen strakt
          sw: c.sw < 0,
          wasInv: false,
          Ls: null,
        };
      const a = this.air;
      a.t += dt;
      const w = r.wb,
        // kropslinjen: fra fødder til bryst. Den holder også, når ryggen er bukket ned om et grab.
        b = _a
          .set(r.pos[6] - r.feet.x, r.pos[7] - r.feet.y, r.pos[8] - r.feet.z)
          .normalize()
          .addScaledVector(c.skiN, 0.6)
          .normalize();
      a.spin += w.dot(b) * dt;
      const lat = _b.crossVectors(a.f, UP).normalize();
      a.flip += -w.dot(lat) * dt;
      a.tot += w.length() * dt;
      a.top = Math.max(a.top, r.com.y);
      a.free = r.Fn > 0 ? 0 : (a.free ?? 0) + dt;
      if (a.Ls && r.Fn > 0) {
        if (a.t < 0.3) {
          a.Ls = null;
          a.Lerr = 0;
        } else a.done = true;
      }
      if (a.free > 0.03 && !a.Ls && !a.done) {
        a.Ls = r.L.clone();
        a.t1 = a.t;
        const l = a.Ls.clone().normalize();
        a.tilt = Math.acos(Math.min(1, Math.abs(l.dot(b)))) / DEG;
        a.side = Math.asin(b.dot(_c.crossVectors(a.f, UP).normalize())) / DEG;
        a.fwd = Math.asin(b.dot(a.f)) / DEG;
      }
      if (a.Ls && !a.done) {
        const e = _c.copy(r.L).sub(a.Ls).length();
        a.Lerr = Math.max(a.Lerr, e);
        a.L = r.L.length();
      }
      const inv = b.y < -0.25;
      if (inv && !a.wasInv) a.inv++;
      a.wasInv = inv;
      if (this.#strakt() > 0.955) a.lang += dt;
      for (let i = 0; i < 2; i++) {
        const g = r.grab[i];
        if (g) {
          let e = a.grabs.find((x) => x.navn === g.name && x.hand === i);
          if (!e) a.grabs.push((e = { navn: g.name, hand: i, t: 0 }));
          e.t += dt;
        }
      }
    } else if (this.air && c.groundT > 0) this.#land();
    if (this.pend) {
      this.pend.t += dt;
      if (this.pend.t > 0.55 && !c.crashed) {
        const p = this.pend;
        this.pend = null;
        this.#award(p.trick);
      }
    }
  }
  /** Står skiene på tværs af railet? */
  #tvaers() {
    return Math.abs(Math.sin(this.sim.ctrl.hjaelp.nu)) > 0.7;
  }
  /** Hvor lang kroppen er lige nu: afstanden fra fødder til bryst i forhold til en helt rank krop. 1 = strakt som et bræt, 0,955 svarer til 35° i hoften med strakte knæ. */
  #strakt() {
    const r = this.sim.rider,
      s = r.sk;
    return (
      Math.hypot(r.pos[6] - r.feet.x, r.pos[7] - r.feet.y, r.pos[8] - r.feet.z) /
      (0.02 + s.shin + s.thigh + s.hipDrop + s.toSpine1 + s.abd + s.chest / 2)
    );
  }
  /** Højdeforskellen på skiernes ender i meter: + = halerne er løftet, og snuderne bærer. På sne måles hver ende mod sneen lige under den, for på et hop buer sneen. På et rail måles der mod railets egen linje. */
  #loeft(rail) {
    const { skis, pos: p } = this.sim.rider,
      T = this.sim.terrain,
      n = this.sim.ctrl.n;
    let l = 0,
      k = 0;
    for (const s of skis) {
      if (s.released) continue;
      const a = s.segs[0].idx * 3,
        b = s.segs[4].idx * 3;
      l += rail
        ? (p[a] - p[b]) * n.x + (p[a + 1] - p[b + 1]) * n.y + (p[a + 2] - p[b + 2]) * n.z
        : p[a + 1] - T.height(p[a], p[a + 2]) - p[b + 1] + T.height(p[b], p[b + 2]);
      k++;
    }
    return k ? l / k : 0;
  }
  /** En butter: den ene ende af skien er løftet, mens den anden bærer. Løftet måles på skiernes egne ender. */
  #butter(dt) {
    const c = this.sim.ctrl;
    if (c.onRail) this.but = null;
    const q = this.but;
    if (c.onRail || (!q && !c.grounded)) return;
    const l = this.#loeft(),
      h = c.butter.w > 0.15 && Math.sign(l) === c.butter.e ? Math.abs(l) : 0, // et kast kan også løfte en ende. Det tæller kun, når spilleren trykker, og enden faktisk er oppe
      f = _c.copy(c.skiF).addScaledVector(c.n, -c.skiF.dot(c.n)).normalize();
    if (!q) {
      if (h > 0.05 && (c.landT > 0.35 || c.landAir < 0.3))
        this.but = { e: Math.sign(l), t: 0, t8: 0, max: 0, rot: 0, rmax: 0, ned: 0, f: f.clone(), sw: c.sw < 0 };
      return;
    }
    const g = Math.atan2(_a.crossVectors(q.f, f).dot(c.n), q.f.dot(f));
    q.f.copy(f);
    q.rot += g;
    q.rmax = Math.max(q.rmax, Math.abs(q.rot));
    if (!c.grounded) return; // et lille hop undervejs hører med
    if (h > 0.05 && Math.sign(l) === q.e) {
      q.t += dt;
      if (h > 0.08) q.t8 += dt;
      q.max = Math.max(q.max, h);
      q.ned = 0;
    } else q.ned += dt;
    // midt i et spin må enden gerne snitte sneen kort
    if (q.ned < (Math.abs(g) > 1.5 * dt ? 0.5 : 0.2)) return;
    this.but = null;
    const text = butterNavn(q);
    if (text)
      this.#award({
        text,
        butter: q.e,
        t: q.t,
        max: q.max,
        spin: halve(q.rmax),
        pts: Math.round(70 * q.t + 200 * q.max + halve(q.rmax) * 0.8),
      });
  }
  #name(a) {
    const board = this.sim.rider.gear === 'board',
      deg = 180 / Math.PI,
      spin = Math.abs(a.but && !a.inv ? a.but.rot : a.spin) * deg, // i en butter tæller skiernes egen drejning, også den på enden før kanten
      flip = Math.abs(a.flip) * deg,
      kvart = !!a.fra !== !!a.paa, // på tværs i den ene ende af svævet: 90, 270 eller 450
      s = kvart ? Math.max(0, Math.round((spin - 90) / 180)) * 180 + 90 : Math.round(spin / 180) * 180,
      fl = Math.round(flip / 360),
      gange = (n) => (n > 1 ? ['', '', 'Double ', 'Triple ', 'Quad '][Math.min(4, n)] : ''),
      dirF = a.flip > 0 ? 'frontflip' : 'backflip',
      parts = [];
    if (a.but ? a.but.sw : a.sw) parts.push('Switch');
    if (a.but) parts.push(ENDE(a.but.e) + ' butter');
    if (a.inv && fl >= 1 && s < 270)
      parts.push(
        stort(gange(fl) + (a.lang > a.t / 2 && !a.grabs.some((x) => x.t > 0.12) ? 'layout ' : '') + dirF),
        ...(s >= 180 ? [String(s)] : []),
      ); // et flip med strakt krop i mindst halvdelen af luften er et layout
    else if (a.inv && flip > 250 && s >= 360) parts.push(gange(a.inv) + (a.flip > 0 ? 'Misty ' : 'Rodeo ') + s);
    else if (a.inv) {
      const t = Math.max(s, Math.round((a.tot * deg) / 180) * 180);
      parts.push(gange(a.inv) + 'Cork ' + t);
    } else if (s >= 180 || (kvart && a.t > 0.7)) parts.push(String(s));
    if (kvart && parts.at(-1)?.endsWith(String(s))) parts.push(a.paa ? 'on' : 'off');
    const g = a.grabs.filter((x) => x.t > 0.12).sort((x, y) => y.t - x.t);
    if (g.length >= 2 && !board && g[0].navn === 'Nose' && g[1].navn === 'Nose') parts.push('Truckdriver');
    else if (g.length >= 2 && g[0].hand !== g[1].hand && g[0].navn === g[1].navn) parts.push('Double ' + g[0].navn);
    else if (g.length) parts.push(g[0].navn);
    return {
      text: parts.join(' ') || (a.t > 0.7 ? 'Straight air' : ''),
      spin: s,
      flips: fl,
      spinRaw: a.spin * deg,
      flipRaw: a.flip * deg,
      strakt: a.lang / a.t, // den del af luften, hvor kroppen var strakt
      grabs: g,
    };
  }
  #land() {
    const a = this.air,
      c = this.sim.ctrl,
      r = this.sim.rider;
    this.air = null;
    if (a.t < 0.28) return;
    this.but = null;
    a.paa = c.onRail && this.#tvaers();
    const n = this.#name(a),
      dist = Math.hypot(r.com.x - a.p0.x, r.com.z - a.p0.z),
      L = Math.max(1, a.Ls?.length() ?? 1);
    const kv = c.hjaelp.nu / (Math.PI / 2),
      skaev = c.onRail ? (Math.abs(kv - Math.round(kv)) * Math.PI) / 2 : Math.abs(c.beta ?? 0), // på et rail er både lige og helt på tværs en ren landing
      q = Math.max(0, 1 - (skaev / 0.9 + (c.err ?? 0) / 0.9) / 2);
    const pts = Math.round(
      (60 * a.t +
        Math.abs(n.spin) * 1.1 +
        Math.abs(n.flips) * 420 +
        n.grabs.reduce((s, g) => s + Math.min(1.6, g.t) * 260, 0) +
        (a.but ? 120 : 0)) *
        (0.6 + 0.6 * q),
    );
    const trick = {
      ...n,
      tilt: a.tilt,
      side: a.side,
      fwd: a.fwd,
      air: a.t,
      dist,
      top: a.top - a.up0,
      L,
      Lerr: a.Lerr,
      quality: q,
      pts,
      x: r.com.x,
      z: r.com.z,
    };
    this.last = trick;
    this.sim.emit('land', { trick });
    if (n.text) this.pend = { t: 0, trick };
  }
  #endRail() {
    const q = this.railRun;
    this.railRun = null;
    const len = q.s1 - q.s0;
    if (q.t < 0.12) return;
    const ang = q.ang / Math.max(1, q.n) / DEG,
      navn = Math.abs(q.pres) > Math.max(0.25, 0.4 * q.t) ? ENDE(q.pres) + ' press' : ang > 45 ? 'Railslide' : '50-50',
      done = len / q.rail.len;
    const trick = {
      text: navn,
      rail: true,
      len,
      done,
      ang,
      t: q.t,
      pts: Math.round(len * 45 * (done > 0.8 ? 1.5 : 1)),
    };
    this.last = trick;
    this.sim.emit('rail', { trick });
    this.#award(trick);
  }
  #award(t) {
    this.score += t.pts;
    this.best = Math.max(this.best, t.pts);
    this.log.push(t);
    this.sim.emit('trick', { trick: t });
  }
  #fail() {
    const a = this.air;
    const trick =
      a && a.t > 0.28
        ? { ...this.#name(a), tilt: a.tilt, side: a.side, fwd: a.fwd, air: a.t, L: a.Ls?.length() ?? 0, Lerr: a.Lerr }
        : this.but && butterNavn(this.but)
          ? { text: butterNavn(this.but), butter: this.but.e }
          : this.pend?.trick;
    this.but = null;
    this.air = null;
    this.railRun = null;
    this.pend = null;
    if (trick) this.sim.emit('bail', { trick });
  }
}
const stort = (s) => s[0].toUpperCase() + s.slice(1),
  ENDE = (e) => (e > 0 ? 'Nose' : 'Tail'), // enden følger skien, også når han kører baglæns
  halve = (rad) => Math.floor((rad / DEG + 50) / 180) * 180, // hele halve omgange
  /** Navnet på en butter på sneen. En kort eller svag en har intet navn. */
  butterNavn = (q) =>
    q.t > 0.4 && q.t8 > 0.2
      ? [...(q.sw ? ['Switch'] : []), ENDE(q.e) + ' butter', ...(halve(q.rmax) ? [halve(q.rmax)] : [])].join(' ')
      : '';
const UP = new Vector3(0, 1, 0),
  _a = V(),
  _b = V(),
  _c = V();
