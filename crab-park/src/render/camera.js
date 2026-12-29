import { Quaternion, Vector3 } from 'three/webgpu';
import { clamp, lerp, smooth } from '../core/math.js';

const V = (x, y, z) => new Vector3(x, y, z),
  UP = V(0, 1, 0);
export const VIEWS = {
  follow: 'Behind the rider',
  film: 'Fisheye filmer',
  close: 'Close-up',
  side: 'From the side',
  low: 'Low',
  head: 'Helmet cam',
};

/** Kritisk dæmpet fjeder: bevæger sig blødt mod målet uden ryk i starten og uden at svinge over. Regnet eksakt, så den er ens ved alle billedhastigheder. */
class Blød {
  constructor(w) {
    this.w = w;
    this.x = null;
    this.v = 0;
  }
  til(m, dt, w = this.w) {
    if (this.x === null) return (this.x = m);
    const e = Math.exp(-w * dt),
      d = this.x - m,
      q = (this.v + w * d) * dt;
    this.x = m + (d + q) * e;
    this.v = (this.v - w * q) * e;
    return this.x;
  }
}
const wrap = (a) => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;

/**
 * Kamera, der følger med som en god filmer: det flytter sig med farten, men lader kroppen arbejde i billedet i stedet for at hoppe med.
 * Det læner sig ind i svingene, trækker sig ud i luften og glider lidt tættere på, når grebet sidder.
 */
export class FollowCam {
  constructor(cam) {
    this.cam = cam;
    this.view = 'follow';
    this.pos = V(0, 0, 0);
    this.p = V(0, 0, 0); // det punkt, kameraet følger
    this.vs = V(0, 0, 0);
    this.cs = V(0, 0, 0);
    this.fresh = true;
    this.shake = 0;
    this.st = 0;
    this.reset();
  }
  reset() {
    this.fresh = true;
    const B = (w) => new Blød(w);
    Object.assign(this, {
      yaw: B(4.2),
      pit: B(3),
      ox: B(6),
      oy: B(6),
      oz: B(6),
      lx: B(8),
      ly: B(8),
      lz: B(8),
      fv: B(3.5),
      rul: B(3.2),
      lift: B(9),
      luft: B(2.6),
      greb: B(2.4),
      hoej: B(5),
      but: B(2.4),
      frit: B(4),
    });
  }
  /** c = krop, v = fart, S = kroppene, height(x,z) = synlig sne, air = tid i luften, grab = holder han fast? */
  update(dt, c, v, S, height, air, zoom = 1, grab = 0) {
    const sp = Math.hypot(v.x, v.z),
      ny = this.fresh;
    if (ny) {
      this.p.copy(c);
      this.vs.copy(v);
    } else {
      this.vs.lerp(v, 1 - Math.exp(-6 * dt));
      this.p.addScaledVector(this.vs, dt).lerp(c, 1 - Math.exp(-5 * dt));
      if (this.p.distanceTo(c) > 2.5) this.p.copy(c); // flyttet, ikke kørt
    }
    const P = this.p;
    // retning: vandret fart, med hældning fra bakken
    if (sp > 0.8 || ny) {
      const hx = sp > 0.8 ? v.x / sp : 0,
        hz = sp > 0.8 ? v.z / sp : -1,
        ahead = 9,
        slope = (height(P.x + hx * ahead, P.z + hz * ahead) - height(P.x - hx * 2, P.z - hz * 2)) / (ahead + 2),
        y = Math.atan2(hx, -hz);
      this.yawM = this.yaw.x === null ? y : this.yaw.x + wrap(y - this.yaw.x);
      this.pitM = clamp(slope * 0.86, -0.62, 0.12);
    }
    const y0 = this.yaw.til(this.yawM, dt, air ? 2.2 : 4.2),
      pit = this.pit.til(this.pitM, dt, air ? 1.8 : 3),
      d = _a.set(Math.sin(y0), pit, -Math.cos(y0)).normalize(),
      right = _c.crossVectors(d, UP).normalize(),
      over = Math.max(0, c.y - height(c.x, c.z) - 1.0),
      hi = this.luft.til(air > 0.12 ? Math.min(1.9, air * 0.9) : 0, dt),
      g1 = this.greb.til(grab ? 1 : 0, dt),
      // I en butter og et press er den ene ende af skien oppe. Så glider han ud til siden og ned, for lige bagfra kan man ikke se skiene bøje.
      ende = (j) => S[j * 7 + 1] - height(S[j * 7], S[j * 7 + 2]),
      but = this.but.til(S && !air ? smooth(0.08, 0.2, Math.abs(ende(18) - ende(14))) : 0, dt, 3.4);
    if (ny || but < 0.03) this.ved = c.x > 0 ? -1 : 1; // ind mod midten af bakken, og samme side i hele butteren
    // Op ad et hop skal man kunne se kanten og landingen. Dér glider han kun lidt ud.
    const hop = height.base
        ? Math.max(
            ...[1, 4, 8, 12].map(
              (q) => height(P.x + d.x * q, P.z + d.z * q) - height.base(P.x + d.x * q, P.z + d.z * q),
            ),
          )
        : 0,
      frit = this.frit.til(lerp(1, 0.72, smooth(0.4, 1, hop)), dt);
    let dist = 3.55,
      up = 1.0,
      side = 0,
      ahead = 2.3,
      lookUp = 0.1,
      fov = 53 + Math.min(12, sp * 0.45);
    if (this.view === 'close') {
      dist = 2.9;
      up = 0.6;
      ahead = 1.1;
      lookUp = 0.05;
      fov -= 4;
    } else if (this.view === 'side') {
      dist = 1.0;
      side = 5.4;
      up = 0.6;
      ahead = 0.6;
      fov = 50;
    } else if (this.view === 'low') {
      dist = 3.7;
      up = 0.02;
      side = 0.9;
      ahead = 1.4;
      lookUp = 0.35;
      fov += 9;
    } else if (this.view === 'film') {
      // en ven på ski lige bagved, lavt og tæt på. I luften bliver han nede på sneen og filmer opad.
      dist = 2.5;
      side = 1.5;
      up = 0;
      ahead = 0.15;
      lookUp = 0.12;
      fov = 92;
    }
    zoom *= 1 - 0.13 * g1;
    dist *= zoom;
    side *= zoom;
    up *= up > 0 ? lerp(1, zoom, 0.7) : 1;
    const film = this.view === 'film',
      ud = this.view === 'follow' || this.view === 'close' ? but * frit : 0, // de andre kameraer står allerede, hvor man har valgt
      om = 0.85 * ud * this.ved;
    ahead *= 1 - 0.8 * ud;
    lookUp -= 0.22 * ud;
    _o.copy(d)
      .multiplyScalar(-(dist + 0.2 * hi) * Math.cos(om))
      .addScaledVector(UP, up * (1 - 0.6 * ud) + (film ? 0 : hi * 0.22))
      .addScaledVector(right, side + dist * Math.sin(om));
    this.pos.set(P.x + this.ox.til(_o.x, dt), P.y + this.oy.til(_o.y, dt), P.z + this.oz.til(_o.z, dt));
    if (film) {
      // Filmeren står selv på ski: højden følger sneen under ham, udjævnet i forhold til bakkens egen hældning, så hop og kanter ikke giver ryk.
      const { x, z } = this.pos,
        b = height.base?.(x, z) ?? 0,
        h = Math.max(...[0, 1.2, 2.4, 3.6, 4.8].map((q) => height(x + d.x * q, z + d.z * q) - b));
      this.pos.y = Math.max(
        b + this.lift.til(h, dt, h > (this.lift.x ?? h) ? 16 : 3) + 0.55 + this.hoej.til(0.3 * over, dt, 3),
        height(x, z) + 0.16,
      );
    } else {
      const g =
        Math.max(height(this.pos.x, this.pos.z), height(this.pos.x + d.x * 1.2, this.pos.z + d.z * 1.2)) +
        (this.view === 'low' ? 0.42 : 0.75);
      this.pos.y = Math.max(
        this.pos.y + this.lift.til(Math.max(0, g - this.pos.y), dt, g - this.pos.y > (this.lift.x ?? 0) ? 10 : 3.2),
        g - 0.22,
      );
    }
    _l.copy(d)
      .multiplyScalar(ahead)
      .addScaledVector(UP, lookUp - (film ? 0 : hi * 0.12));
    const f = this.fv.til(fov, dt),
      rul = this.rul.til(air ? 0 : clamp(-this.yaw.v * sp * 0.0075, -0.085, 0.085), dt);
    this.st += dt;
    if (this.view === 'head' && S) {
      const e = 21;
      _q.set(S[e + 3], S[e + 4], S[e + 5], S[e + 6]);
      this.pos
        .set(0, 0.1, -0.13)
        .applyQuaternion(_q)
        .add(_b.set(S[e], S[e + 1], S[e + 2]));
      this.cam.position.copy(this.pos);
      this.cam.quaternion.slerp(_q, ny ? 1 : 1 - Math.exp(-14 * dt));
      this.cam.fov = 92;
    } else {
      const t = this.st,
        hd = film ? 1 : 0.22; // lidt hånd på kameraet
      _l.set(P.x + this.lx.til(_l.x, dt), P.y + this.ly.til(_l.y, dt), P.z + this.lz.til(_l.z, dt));
      if (film) {
        // fiskeøjet holder rytteren i midten, men uden at ryste med hans krop
        if (ny) this.cs.copy(c);
        else this.cs.addScaledVector(v, dt).lerp(c, 1 - Math.exp(-9 * dt));
        _l.lerp(_b.set(this.cs.x, this.cs.y + 0.1, this.cs.z), 0.6);
      }
      this.cam.position
        .copy(this.pos)
        .addScaledVector(right, (Math.sin(t * 1.9) * 0.6 + Math.sin(t * 3.7 + 1) * 0.4) * 0.018 * hd)
        .addScaledVector(UP, (Math.sin(t * 2.3 + 2) * 0.6 + Math.sin(t * 5.1) * 0.25) * 0.018 * hd);
      if (this.shake > 0.001) {
        this.cam.position
          .addScaledVector(right, Math.sin(t * 47) * this.shake * 0.03)
          .addScaledVector(UP, Math.sin(t * 61 + 1) * this.shake * 0.045);
        this.shake *= Math.exp(-6 * dt);
      }
      this.cam.up.copy(UP);
      this.cam.lookAt(_l);
      this.cam.rotateZ(rul + Math.sin(t * 1.3 + 0.5) * 0.006 * hd);
      this.cam.fov = f;
    }
    this.cam.updateProjectionMatrix();
    this.fresh = false;
  }
  bump(x) {
    this.shake = Math.min(1.4, this.shake + x);
  }
}

const _a = V(0, 0, 0),
  _b = V(0, 0, 0),
  _c = V(0, 0, 0),
  _o = V(0, 0, 0),
  _l = V(0, 0, 0),
  _q = new Quaternion();

/** Kredser om et punkt: garderobe og redigering. */
export class OrbitCam {
  constructor(cam) {
    this.cam = cam;
    this.yaw = 0.5;
    this.pitch = 0.12;
    this.dist = 3.6;
    this.t = V(0, 0, 0);
    this.shift = 0;
  }
  drag(dx, dy) {
    this.yaw -= dx * 0.008;
    this.pitch = clamp(this.pitch + dy * 0.006, -0.2, 1.35);
  }
  zoom(d) {
    this.dist = clamp(this.dist * Math.exp(d * 0.0012), 1.1, 14);
  }
  update(c, height, base = 0) {
    const a = this.yaw + base,
      p = this.pitch,
      o = _a.set(Math.sin(a) * Math.cos(p), Math.sin(p), Math.cos(a) * Math.cos(p));
    this.cam.position.copy(c).addScaledVector(o, this.dist);
    const g = height(this.cam.position.x, this.cam.position.z) + 0.2;
    if (this.cam.position.y < g) this.cam.position.y = g;
    this.cam.up.copy(UP);
    this.cam.lookAt(c);
    this.cam.fov = 38;
    this.cam.updateProjectionMatrix();
    if (this.shift) {
      // flyt billedet til siden, så menuen ikke dækker rytteren
      const r = _b.setFromMatrixColumn(this.cam.matrixWorld.makeRotationFromQuaternion(this.cam.quaternion), 0);
      this.cam.position.addScaledVector(r, this.shift * this.dist);
    }
  }
}
