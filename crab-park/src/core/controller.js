import { Matrix4, Quaternion, Vector3 } from 'three';
import { Arme } from './arme.js';
import { Butter } from './butter.js';
import { GRABS } from './config.js';
import { Fold } from './fold.js';
import { AX, AY, AZ, DEG, clamp, damp, lerp, qAxis, rotVec, smooth, wrapPi } from './math.js';
import { Railhjaelp } from './railhjaelp.js';
import { AKSER } from './reach.js';
import { solve3 } from './rider.js';
import { ballistic } from './terrain.js';

const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z),
  UP = V(0, 1, 0),
  /** Lige ud over et hop, der har et langt rør bag sig (#ligeUd). */
  LIGE = {
    fra: 6, // så langt før kanten overtager skienes retning fra hældningen, m
    ret: 1.5, // så meget retter han op for sin egen fart til siden. Mere end det svinger
    hd: 0.06, // og så skævt højst, rad
    g: 25, // hvor hurtigt skiene følger, 1/s
    w: 2.5, // og højst, rad/s
    skub: 4, // så hårdt sætter fødderne fra til siden mod det træk, kastet giver, m/s²
    skubG: 30,
  };
export const emptyInput = () => ({
  lean: 0,
  fore: 0,
  tx: 0,
  ty: 0,
  crouch: 0,
  handL: 0,
  handR: 0,
  brake: 0,
  fold: 0 /* -1 = tuck, 1 = strakt, se fold.js */,
});

/**
 * Oversætter pinde til kropsholdning. Der er ingen tricks her: kun hvor meget kroppen er vredet, foldet og samlet,
 * hvor hænderne rækker hen, og hvordan rytteren holder balancen, mens skiene har fat i noget.
 */
export class Controller {
  constructor(rider, terrain, tw) {
    this.r = rider;
    this.terrain = terrain;
    this.tw = tw;
    this.reset();
  }

  reset() {
    // alt andet end de faste henvisninger nulstilles, så et nyt forsøg aldrig arver noget fra det forrige
    for (const k of Object.keys(this)) if (!['r', 'terrain', 'tw', 'event'].includes(k)) this[k] = undefined;
    Object.assign(this, {
      time: 0,
      ro: 0,
      roM: 0,
      hv: 1,
      hvT: 1,
      hvTid: 0,
      fodS: 0,
      svS: 0,
      svM: 0,
      svT: 0,
      svR: 0,
      lavS: 0,
      trimW: 0,
      spinTrim: 0,
      landT: 9,
      landAir: 0,
      fly: false,
      grounded: true,
      airT: 0,
      groundT: 1,
      load: 1,
      loadF: 1,
      onRail: false,
      railT: 9,
      crashed: false,
      crashT: 0,
      errT: 0,
      sw: 1,
      speed: 0,
      crouch: 0.3,
      twist: 0,
      fold: 0,
      armsIn: 0.3,
      tuck: 0.25,
      popT: 0,
      throwT: 9,
      throwing: false,
      prevCrouch: 0,
      lastHold: 0,
      phase: 'ride',
      spinDir: 0,
      brakeSide: 1,
      bail: 0,
      wind: { x: 0, y: 0 },
      rs: { x: 0, y: 0 },
      throwDir: { x: 0, y: 0 },
      windPeak: 0,
      throwLead: 0,
      lip: null,
      pred: null,
      balI: 0,
      balP: 0,
      kick: 0,
      twM: 0,
      fdM: 0,
      thrFrom: null,
      thrDur: 0.3,
      popAge: 9,
      popDur: 0.3,
      tuckR: 0.5,
      armR: 0.5,
      drift: 0,
      armTilt: 0,
      phi: 0,
      phiCmd: 0,
      gF: 0,
      offT: 0,
      lipK: null,
      reach: [0, 0],
      saved: [false, false],
      grabKey: [null, null],
      assistNm: 0,
      gripBreak: [0, 0],
    });
    this.n = V(0, 1, 0);
    this.nS = V(0, 1, 0);
    this.f = V(0, 0, -1);
    this.right = V(1, 0, 0);
    this.aDes = V(0, 1, 0);
    this.aPrev = V(0, 1, 0);
    this.wDes = V();
    this.wTrim = V();
    this.Mf = V();
    this.a = V(0, 1, 0);
    this.dc = V(0, 1, 0);
    this.alpha = V();
    this.acc = V();
    this.dF = { x: 0, f: 1 };
    this.yawRate = 0;
    this.lookQ = new Quaternion();
    this.qF = new Quaternion();
    this.qT = new Quaternion();
    this.travel = V(0, 0, -1);
    this.skiF = V(0, 0, -1);
    this.skiN = V(0, 1, 0);
    this.takeoff = null;
    this.p = {
      ext: 0.83,
      comX: 0,
      comZ: 0,
      pelvis: new Quaternion(),
      spine: new Quaternion(),
      head: new Quaternion(),
      hand: [V(), V()],
      pole: [V(-0.5, -0.3, 0.8), V(0.5, -0.3, 0.8)],
      foot: [
        { p: V(), q: new Quaternion() },
        { p: V(), q: new Quaternion() },
      ],
    };
    this.handS = [V(-0.34, -0.48, -0.06), V(0.34, -0.48, -0.06)];
    this.pel = { yaw: 0, pitch: 0.2, roll: 0 };
    this.spi = { yaw: 0, pitch: 0.3, roll: 0 };
    this.legYaw = 0;
    this.legPitch = 0;
    this.legRoll = 0;
    this.grabP = [null, null];
    this.pullT = [null, null];
    this.tweak = [null, null];
    this.grabW = [0, 0];
    this.tweakX = 0;
    this.tweakY = 0;
    this.nF = { x: 0, z: 0 };
    this.sup = V();
    this.supX = V();
    this.spread = 0;
    this.kill = 0;
    this.flipSpin = 0;
    this.butter = new Butter(this);
    this.folden = new Fold(this);
    this.arme = new Arme(this);
    this.hjaelp = new Railhjaelp(this);
  }

  /** Starter et afsæt. Varer 0,2-0,42 s; på et hop breder rytteren det ud, så det slutter ved kanten. */
  #fit(x, y) {
    // En kører ved, hvor hårdt der skal kastes for at nå rundt. Er et flip eller en cork for svag til den tid, hoppet giver, lægger han lige nok i.
    // Det er stadig benene og kroppen, der laver rotationen i afsættet, og `reflex` 0 slår det fra.
    if (this.lip?.pred) this.lipR = this.hjaelp.foran(); // lander han på et rail, er luften kortere
    const T = (this.lip?.pred?.t ?? this.lipT ?? 0) - (this.lipR ?? 0),
      k = Math.min(1, this.tw.reflex * 1.25),
      a = Math.hypot(x, y);
    if (this.lip?.pred) this.lipT = this.lip.pred.t;
    if (T < 0.75 || k <= 0 || a < 1e-3) return { x, y };
    const P = this.tw.throwPower,
      gx = x * 26 * P,
      gy = y * 40 * P,
      m = Math.hypot(gx, gy),
      dy = Math.abs(gy) / m;
    const board = this.r.gear === 'board';
    if (dy < 0.4) {
      // Spin: tag lige så meget med, at det går op i hele halve omgange, når landingen kommer. Kastets størrelse vælger, om det bliver 180, 360, 540 ...
      // Med hånden på skien drejer kroppen langsommere, og så kan han ikke rette farten. Han tager nok med til et greb (`mere`), og uden greb bremser armene.
      const mere = board ? 1.25 : 1.22,
        KP = ((board ? 3.28 : 3.38) * mere * this.r.inertiK) / (board ? 1.15 : 1),
        A = (m * T) / KP, // så langt ville kastet nå rundt af sig selv
        hel = this.lipR === undefined ? Math.PI : Math.PI / 2, // ned på et rail må det også gå op i kvarte omgange
        N = Math.max(1, Math.round((A * lerp(1, mere, smooth(0.6, 1, a))) / hel)) * hel; // de største kast går efter flest omgange, også hvis der ikke er plads til et langt greb
      if (A < 1.4) return { x, y };
      const s = lerp(1, clamp(N / A, 0.7, 1.45), k);
      this.spinGoal = A * s;
      return { x: x * s, y: y * s };
    }
    if (a < 0.2) return { x, y: y * smooth(0.14, 0.2, a) };
    // Flip og cork: vælg det antal omgange, der ligger nærmest kastet, og tag det impulsmoment med, som passer til en krop, der hverken er helt strakt eller helt samlet.
    // Så er der plads til at holde et greb undervejs.
    const mk = this.r.inertiK,
      turn = 2 * Math.PI * (dy > 0.9 ? (y < 0 ? 0.86 : 1.15) : 1);
    let best = Infinity,
      L = m;
    this.spinGoal = undefined;
    for (let q = 0; q < 3; q++) {
      const l = ((q ? 7.4 : 8.2) * mk * (turn + q * 2 * Math.PI)) / (T - 0.12),
        e = Math.abs(Math.log(m / l));
      if (e < best) {
        best = e;
        L = l;
        this.flipGoal = turn + q * 2 * Math.PI;
      }
    }
    const s = lerp(1, L / m, k);
    return { x: x * s, y: y * s };
  }
  #push0(fast) {
    const l = this.lip,
      base = lerp(0.38, 0.25, fast) / Math.sqrt(this.tw.popPower);
    this.popDur = l && l.k.kind === 'kicker' && l.t < 0.52 ? clamp(l.t + 0.01, 0.2, 0.43) : base;
    this.popC = Math.max(0.15, this.crouch);
    this.popAge = 0;
    this.popT = this.popDur + 0.1;
  }

  /** Et lille afsæt til siden, af railet (railhjaelp.js). */
  hopAf() {
    this.#push0(1);
  }

  /** Et snurreafsæt for enden af et rail (railhjaelp.js): d = 1 til højre, amp = kastets størrelse, tid = varigheden. */
  snurAf(d, amp, tid) {
    this.#push0(0.75);
    this.throwing = this.auto = true;
    this.throwT = 0;
    this.throwDir = { x: d, y: 0 };
    this.throwFrom = { x: -d, y: 0 };
    this.throwAmp = { x: d * amp, y: 0 };
    this.popDur = this.thrDur = tid;
    this.popT = tid + 0.1;
    this.thrFrom = { tw: this.twist, fd: this.fold };
  }

  /** Skirammen: gennemsnit af begge ski (eller brættet). F-rammen har rytterens næse langs -Z. */
  #frame() {
    const r = this.r,
      t = _t;
    this.skiF.set(0, 0, 0);
    this.skiN.set(0, 0, 0);
    let c = 0;
    for (let i = 0; i < r.skis.length; i++) {
      if (r.skis[i].released) continue;
      this.skiF.add(r.skiDir(i, t));
      this.skiN.add(r.skiUp(i, t));
      c++;
    }
    if (!c) {
      r.axis(0, 2, this.skiF).negate();
      r.axis(0, 1, this.skiN);
    }
    if (this.skiF.lengthSq() < 0.05) r.axis(0, 2, this.skiF).negate();
    this.skiF.normalize();
    if (this.skiN.lengthSq() < 0.05) this.skiN.copy(UP);
    this.skiN.normalize();
    // F som kvaternion: Y = skiens normal, -Z = rytterens næse
    _g1.crossVectors(this.skiF, this.skiN).normalize();
    _g2.crossVectors(_g1, this.skiN).negate();
    this.qF.setFromRotationMatrix(_m.makeBasis(_g1, this.skiN, _g3.copy(_g2).negate()));
    if (r.gear === 'board') this.qF.multiply(_q2.setFromAxisAngle(AY, -r.boardYaw));
  }

  tick(dt, input) {
    const { r, tw, terrain } = this,
      board = r.gear === 'board',
      M = r.totalNow,
      g0 = tw.gravity,
      st = r.stance;
    this.time += dt;
    input = this.folden.tick(dt, input); // folder han i luften, viger pindenes andre virkninger dér
    this.brakeIn = input.brake;
    // ---- kontakt
    const load = r.Fn / (M * g0);
    this.load = load;
    this.loadF = damp(this.loadF, load, 22, dt);
    this.onRail = r.railN > 25;
    this.railT = this.onRail ? 0 : this.railT + dt;
    if (r.railTouch) this.rail = r.railTouch;
    const was = this.grounded;
    if (load > 0.12) {
      this.groundT = was ? this.groundT + dt : 0;
      // et mikro-hop lige efter touchdown hører med til samme landing
      if (!was && (this.airT > 0.25 || !this.landing)) this.landing = { t: this.time, air: this.airT };
      this.grounded = true;
      this.offT = 0;
    } else {
      this.offT = (this.offT || 0) + dt;
      if (this.offT > 0.045) this.grounded = false;
    }
    this.landT = this.landing ? this.time - this.landing.t : 9;
    this.landAir = this.landing?.air ?? 0;
    if (this.grounded) this.airT = 0;
    else {
      if (was)
        this.takeoff = {
          t: this.time,
          L: r.L.clone(),
          v: r.vcom.clone(),
          p: r.com.clone(),
          wind: this.windPeak,
          throwT: this.throwT,
          throwing: this.throwT < 0.6,
        };
      this.airT += dt;
    }
    // et kort slip lige efter en landing er ikke et nyt svæv: bliv i landingsstillingen
    this.fly =
      !this.grounded &&
      (this.landT > 0.8 || this.airT > 0.12) &&
      !(this.onRamp && (this.high ?? 0) < 0.35 && this.airT < 0.4);
    this.#frame();
    const S = _s;
    terrain.sample(r.feet.x, r.feet.z, S);
    const v = r.vcom,
      look = 0.05;
    this.high = r.feet.y - 0.1 - S.h;
    this.onRamp = !!S.ramp;
    _n.set(S.nx, S.ny, S.nz);
    terrain.sample(r.feet.x + v.x * look, r.feet.z + v.z * look, S);
    if (!S.k || S.ramp === terrain.sample(r.feet.x, r.feet.z, _s2).ramp) _n.add(_t.set(S.nx, S.ny, S.nz));
    _n.normalize();
    if (this.onRail && this.rail) {
      const q = this.rail.dir,
        hd = Math.hypot(q.dx, q.dz);
      _n.set((-q.dx / hd) * q.dy, hd, (-q.dz / hd) * q.dy);
    }
    if (this.grounded || this.airT > 0.3) {
      const k = 1 - Math.exp(-(this.grounded ? 40 : 6) * dt);
      this.nS.lerp(_n, k).normalize(); // sneen, som den er: den følger fødderne
      this.n.lerp(this.hjaelp.lod(_n, S), k).normalize(); // og den, kroppen balancerer efter
    }
    const n = this.n;
    this.speed = v.length();
    this.travel.copy(v).addScaledVector(n, -v.dot(n));
    const sp = this.travel.length();
    _t.copy(this.skiF).addScaledVector(n, -this.skiF.dot(n));
    if (_t.lengthSq() < 1e-3) _t.copy(this.f);
    _t.normalize();
    if (sp > 1.2) {
      this.travel.divideScalar(sp);
      if (this.grounded && !this.onRail) {
        const d = _t.dot(this.travel);
        if (Math.abs(d) > 0.35) this.sw = Math.sign(d);
        // Lige efter en start fra mærket skifter retningen blødt fra skienes til fartens. På tværs af bakken er der op til 90 grader imellem, og et spring vælter ham ved lav tyngde.
        if (this.glider !== undefined) this.travel.lerp(_t.multiplyScalar(this.sw), smooth(3, 1.2, sp)).normalize();
      }
    } else if ((this.brakeIn ?? 0) > 0.2 && this.grounded && !this.onRail && n.y < 0.9995) {
      // Næsten stille med bremsen holdt: regn stadig ned ad bakke som køreretningen, så kanten bliver ved med at holde.
      this.travel.set(n.x * n.y, n.y * n.y - 1, n.z * n.y).normalize();
    } else this.travel.copy(_t).multiplyScalar(this.sw);
    this.f.copy(this.travel);
    this.right.crossVectors(this.f, n).normalize();
    if (r.Fn > 40) {
      _t2.copy(r.Fc).normalize();
      this.dc.lerp(_t2, 1 - Math.exp(-14 * dt)).normalize();
    } else this.dc.lerp(n, 1 - Math.exp(-8 * dt)).normalize();
    // rytterens ramme i forhold til fartretningen
    const nose = _t3.copy(_t);
    if (board) nose.applyAxisAngle(n, -r.boardYaw); // rytterens næse
    const nr = _t4.crossVectors(nose, n);
    if (this.grounded) {
      this.dF.x = this.travel.dot(nr);
      this.dF.f = this.travel.dot(nose);
    }

    // Støttepunktet: midt mellem fødderne, men flyttet mod den ski, der bærer mest
    _t2.set(0, 0, 0);
    if (!board && this.grounded && !this.onRail && r.Fn > 40 && !r.skis[0].released && !r.skis[1].released) {
      const l0 = r.skis[0].load,
        l1 = r.skis[1].load,
        k = (l1 - l0) / Math.max(60, l0 + l1) / 2,
        p = r.pos;
      _t2.set((p[39] - p[30]) * k, (p[40] - p[31]) * k, (p[41] - p[32]) * k);
      if (this.throwing || this.lip?.k.kind === 'kicker') _t2.set(0, 0, 0);
    }
    this.supX.lerp(_t2, 1 - Math.exp(-22 * dt));

    // ---- windup og kast
    const rs = this.rs,
      px = rs.x,
      py = rs.y;
    rs.x = clamp(input.tx, -1, 1);
    rs.y = clamp(input.ty, -1, 1);
    const moving = Math.hypot(rs.x - px, rs.y - py) > 0.02;
    this.flickT = moving ? (this.flickT ?? 0) + dt : Math.max(0, (this.flickT ?? 0) - dt * 2);
    const w = this.wind,
      dx = rs.x - w.x,
      dy = rs.y - w.y,
      wl = Math.hypot(w.x, w.y),
      dl = Math.hypot(dx, dy),
      rl = Math.hypot(rs.x, rs.y);
    this.throwT += dt;
    if (rl > 0.3 && wl > 0.3) this.lastHold += dt;
    else this.lastHold = Math.max(0, this.lastHold - 3 * dt);
    // Ved et hop tæller også små vrid, så rotationen følger pinden jævnt fra 180 og op. På flad piste skal der et tydeligt kast til.
    const wTh = this.lip?.k.kind === 'kicker' ? 0.16 : this.butter.s > 0.6 ? 0.25 : 0.4;
    if (
      this.grounded &&
      !this.throwing &&
      this.railT > 0.3 &&
      wl > wTh &&
      (this.windOk ?? 0) > 0.08 &&
      dl > wTh * 1.5 &&
      dx * w.x + dy * w.y < 0 &&
      !this.butter.kast(dx, dy)
    ) {
      this.throwing = true;
      this.auto = false;
      this.throwAmp = { x: 0, y: 0 };
      this.throwT = 0;
      this.throwDir = { x: dx / dl, y: dy / dl };
      this.windPeak = wl;
      this.throwFrom = { x: w.x, y: w.y };
      this.#push0(clamp(1 - (this.flickT ?? 0.1) / 0.3, 0, 1));
      this.thrDur = this.popDur;
      this.thrFrom = { tw: this.twist, fd: this.fold };
    }
    if (this.throwing && !this.auto) {
      const ex = rs.x - (this.throwFrom?.x ?? 0),
        ey = rs.y - (this.throwFrom?.y ?? 0),
        l = Math.hypot(ex, ey);
      if (l > 0.2) this.throwDir = { x: ex / l, y: ey / l };
      this.throwAmp = this.butter.skraat(this.#fit(clamp(ex / 2, -1, 1), clamp(ey / 2, -1, 1)));
    }
    if (this.throwing && ((this.grounded && this.throwT > 0.6) || (!this.grounded && this.airT > 0.12)))
      this.throwing = false;
    const lag = 1 - Math.exp(-(this.throwing ? 3 : 7) * dt);
    if (!this.grounded || this.railT < 0.3 || (this.landT < 0.3 && this.landAir > 0.3)) {
      w.x = rs.x;
      w.y = rs.y;
      this.windOk = 0;
    } else {
      w.x += dx * lag;
      w.y += dy * lag;
      this.windOk = Math.hypot(w.x, w.y) > wTh ? (this.windOk ?? 0) + dt : 0;
    }
    // ---- benene: samle og springe
    const btn = clamp(input.crouch, 0, 1);
    const ombord = this.hjaelp.ombord; // på et rail tæller knappen også, mens han er let et øjeblik over et knæk
    if (
      (this.grounded ? this.crouch > 0.5 || ombord : ombord) &&
      this.prevCrouch - btn > 0.05 &&
      this.popT <= 0 &&
      !this.throwing &&
      btn < 0.5
    )
      this.popQ = 0.7;
    if (this.popQ > 0) {
      // Hop ud af et sving: ret kroppen op først, og sæt så af. Ellers sender benene én sidelæns ud over sneen.
      this.popQ -= dt;
      if ((!this.grounded && !ombord) || this.throwing || this.popT > 0 || this.crashed) this.popQ = 0;
      else if (!this.grounded) this.popQ = Math.max(this.popQ, 0.1);
      else if (Math.abs(this.phiB ?? 0) < 20 * DEG || this.lip?.k.kind === 'kicker' || this.onRail) {
        this.popQ = 0;
        this.#push0(1);
      }
    }
    this.prevCrouch = damp(this.prevCrouch, btn, 25, dt);
    this.popT -= dt;
    this.popAge = (this.popAge ?? 9) + dt;
    this.#lipAhead();
    if (!this.grounded) this.#predict(dt);
    else {
      this.pred = null;
    }
    this.#railPlan(dt, input);
    const bu = this.butter.tick(dt, input);
    this.railS = damp(
      this.railS ?? 0,
      this.onRail || this.railNear || (this.railT ?? 9) < 0.5 ? 1 : 0,
      this.onRail ? 14 : 6,
      dt,
    );
    const inWind =
      this.grounded && !this.throwing && this.landT > 0.3
        ? smooth(0.25, 0.85, rl) * lerp(1, 0.68, clamp(-rs.y, 0, 1))
        : 0;
    const LO = LOES[board ? 'board' : 'ski'];
    let c, rate;
    if (!this.fly) {
      // I sving strækkes benene ud til siden, og i skiftet bøjes de, så tyngdepunktet holder sin højde og skiene bliver på sneen.
      const pb = Math.abs(this.phiB ?? 0),
        pm = (this.phiMem = Math.max(pb, damp(this.phiMem ?? 0, 0, 1.5, dt))),
        wt = this.onRail || this.throwing || this.lip ? 0 : smooth(0.2, 0.55, pm),
        // Rank og løs, når han bare kører. Ned i knæene, når der skal arbejdes: hårde sving og rails.
        lavT = this.onRail || this.railNear || this.landT < 0.7 ? 1 : smooth(0.25, 0.8, Math.abs(input.lean)),
        lav = (this.lavS = damp(this.lavS ?? 0, lavT, lavT > (this.lavS ?? 0) ? 7 : 2.6, dt)), // ned med det samme, op i ro og mag
        rank = st.crouch - LO.ned * this.ro,
        base = lerp(
          Math.max(rank, lerp(rank, 0.3, lav)),
          (0.965 - Math.min(0.94, (0.92 * Math.cos(pm)) / Math.cos(Math.min(1.2, pb)))) / 0.465,
          wt,
        );
      const la = this.landAir,
        held = la > 0.6 && tw.reflex > 0.05 ? btn * smooth(0.35, 0.8, this.landT) : btn; // holdes knappen i landingen, skal benene stadig kunne fjedre
      // Afterbang: er landingen klaret, rejser han sig helt op og står bare der et øjeblik med løse arme.
      this.bang =
        la > 0.6 && !this.crashed
          ? smooth(0.5, 0.95, this.landT) *
            smooth(2.6, 1.7, this.landT) *
            (1 - clamp(Math.abs(input.lean) * 2 + rl * 2 + btn + input.brake, 0, 1))
          : 0;
      c = Math.max(base * (1 - 0.55 * this.bang), held, inWind * 0.7, input.brake * 0.55, this.popQ > 0 ? 0.85 : 0);
      rate = lerp(9, 18, wt);
      if (la > 0.3 && this.landT < 0.9) {
        const g = this.landT;
        if (g < 0.3) {
          // Benene følger kroppen ned og bremser den undervejs. Skubbede de imod som en fjeder, ville landingen kaste rytteren op igen.
          const vd = _t.copy(r.vfeet).sub(r.vcom).dot(this.n);
          this.crouch = Math.min(0.97, this.crouch + Math.max(0, vd) * 2.2 * dt);
          c = Math.max(c, this.crouch, lerp(0.62, 0.85, smooth(0.8, 2.5, la)));
          rate = 6;
        } else rate = lerp(1.5, 7, smooth(0.35, 0.9, g));
      }
      if (this.onRail) c = Math.max(c, 0.42);
      this.drift = this.armTilt = 0;
    } else {
      c = this.#airShape(dt, input, btn);
      rate = 13;
    }
    // afsæt: benene accelererer ud gennem hele skubbet (som et rigtigt spring), i stedet for at springe til fuld længde
    if (this.popT > 0 && (this.grounded || this.airT < 0.1)) {
      const u = clamp(this.popAge / this.popDur, 0, 1);
      this.crouch = this.popC - (this.popC + 0.08) * u * u;
    } else this.crouch = damp(this.crouch, c, rate, dt);
    if (this.crashed) {
      this.crashT += dt;
    }

    // ---- Ro: kører han bare, falder han ned i sin egen løse stilling. Den kommer langsomt, og den slippes, så snart der skal arbejdes.
    const roT =
      this.fly || this.crashed || this.throwing || this.popT > 0 || this.onRail || this.railNear
        ? 0
        : (1 - bu.s) *
          (st.loes ?? 1) *
          (1 - smooth(0.1, 0.4, Math.abs(input.fore))) *
          (1 - this.lavS) *
          (1 - clamp(rl * 1.8, 0, 1)) *
          (1 - btn) *
          (1 - input.brake) *
          smooth(0.5, 1, this.throwT) *
          (this.lip?.k.kind === 'kicker' || this.lip?.k.kind === 'railramp' ? smooth(0.45, 1.1, this.lip.t) : 1) *
          (this.landAir > 0.3 ? smooth(0.8, 2.4, this.landT) : 1); // han samler sig før enhver kant, også den for enden af en rampe op til et rail
    // to led efter hinanden, så bevægelsen også begynder blødt
    this.roM = damp(this.roM, roT, roT > this.roM ? 2.2 : 12, dt);
    this.ro = damp(this.ro, this.roM, roT < this.ro ? 10 : 2.4, dt);
    // Hvilebenet: efter et sving bliver han hængende på yderbenet, og kører han længe lige ud, skifter han roligt ben. På bræt er det altid det bageste.
    if (board) this.hvT = this.dF.x < 0 ? 1 : -1;
    else if (Math.abs(input.lean) > 0.3) {
      this.hvT = input.lean * this.dF.f > 0 ? -1 : 1;
      this.hvTid = 0;
    } else if ((this.hvTid += dt) > 8) {
      this.hvT = -this.hvT;
      this.hvTid = 0;
    }
    this.hv = damp(this.hv, this.hvT, 1.6, dt);
    const ro = this.ro,
      hvil = this.hv * ro;
    this.fodS = damp(this.fodS, hvil, Math.abs(hvil) < Math.abs(this.fodS) ? 10 : 3.5, dt); // hurtigt hjem, når der skal arbejdes, og roligt frem igen
    // ---- kropsholdning
    const cr = this.crouch,
      air = this.fly,
      rangeT = (air ? 78 : 100) * DEG * tw.twistRange,
      settle = this.grounded && this.landAir > 0.3 && this.throwT > 0.6 ? smooth(0.15, 0.6, this.landT) : 1,
      tT = this.hjaelp.ombord && !this.throwing ? this.hjaelp.vrid() : -rs.x * rangeT * settle,
      foldT =
        air && this.airT > 0.1
          ? rs.y * 0.5 * (1 - smooth(0.25, 0.75, this.crouch)) * (1 - 0.8 * (this.near ?? 0))
          : rs.y * settle;
    this.windUp = this.grounded && !this.throwing ? Math.min(1, Math.abs(this.twist) / 0.9) : 0;
    const quick = this.throwT < 0.4,
      rT = quick ? 60 : air || this.hjaelp.ombord ? 9 : 4.2;
    this.twM = damp(this.twM ?? 0, tT, quick ? 90 : rT * 1.6, dt);
    this.fdM = damp(this.fdM ?? 0, foldT, quick ? 90 : rT * 1.6, dt);
    if (this.throwT < (this.thrDur ?? 0.3) + 0.04 && this.thrFrom) {
      const u = Math.pow(clamp(this.throwT / this.thrDur, 0, 1), 1.7);
      this.twist = lerp(this.thrFrom.tw, tT, u);
      this.fold = lerp(this.thrFrom.fd, foldT, foldT > this.thrFrom.fd ? u * u : u);
      this.twM = this.twist;
      this.fdM = this.fold;
    } else {
      this.twist = damp(this.twist, this.twM, rT * (quick ? 1 : 1.6), dt);
      this.fold = damp(this.fold, this.fdM, rT * (quick ? 1 : 1.6), dt);
    }
    const lean = clamp(input.lean, -1, 1),
      brake = input.brake,
      P = this.p,
      k = clamp(cr, 0, 1);
    const open = board ? this.dF.x * -1 : 0; // brættet: åbn overkroppen mod fartretningen
    const swi = !board && this.sw < 0 && this.grounded ? 1 : 0;
    this.swL = damp(this.swL ?? 0, swi, 4, dt);
    const pelYaw =
        clamp(this.twist * 0.36, -42 * DEG, 42 * DEG) +
        (board ? open * 14 * DEG : this.swL * 12 * DEG) -
        LO.yaw * DEG * hvil,
      spiYaw = this.twist * 0.64 + (board ? open * 22 * DEG : this.swL * 26 * DEG) + LO.yaw * DEG * hvil;
    const wu = this.grounded
      ? this.throwing
        ? Math.abs(this.throwDir.x)
        : inWind * clamp(Math.abs(rs.x) * 1.3, 0, 1)
      : 0;
    this.wuL = damp(this.wuL ?? 0, wu, 10, dt);
    let pelPitch = lerp(6, lerp(board ? 20 : 27, 13, this.wuL), k) * DEG,
      spiPitch = lerp(board ? 7 : 8, lerp(board ? 13 : 20, 0, this.wuL), k) * DEG;
    const bang = air ? 0 : (this.bang ?? 0);
    pelPitch = lerp(pelPitch - 5 * DEG * bang, LO.pel * DEG, ro);
    spiPitch = lerp(spiPitch - 7 * DEG * bang, (LO.spi + 1.2 * Math.sin(this.time * 1.4)) * DEG, ro); // han trækker vejret
    if (air) {
      // Klar til landing: overkroppen frem og hoften lidt bag fødderne. Så kan benene folde helt sammen, uden at skaftet på støvlen rammer bunden.
      const rdy = (this.near ?? 0) * (this.pred?.rail ? 0 : smooth(0.4, 0.9, this.airT + (this.pred?.t ?? 0))); // små hop og rails klares uden
      pelPitch = Math.max(lerp(6, 54, smooth(0.1, 1, k)), (board ? 20 : 26) * rdy) * DEG;
      spiPitch = Math.max(lerp(8, 50, k), (board ? 16 : 22) * rdy) * DEG;
    }
    // fold er i fartretningen: omsæt til rytterens egen frem/side
    const F = this.fold,
      load0 = this.grounded && !this.throwing,
      fA = F > 0 ? 34 * DEG * F : (load0 ? 8 : 27) * DEG * F,
      sA = F > 0 ? 34 * DEG * F : (load0 ? 26 : 42) * DEG * F,
      df = this.dF.f,
      dxF = this.dF.x;
    // Kroppen bøjer forover i skiens retning og vrider sig om sin egen (bøjede) akse, som en rygsøjle gør: først bøjning, så vrid.
    const tq = _q,
      fw = Math.min(1, Math.hypot(df, dxF));
    P.pelvis.setFromAxisAngle(AX, -pelPitch);
    if (Math.abs(fA) > 1e-3) {
      tq.setFromAxisAngle(_ax.set(-df, 0, -dxF).normalize(), fA * fw);
      P.pelvis.premultiply(tq);
    }
    // angulering: overkroppen retter sig op, når skiene kantes
    const ang = this.grounded ? clamp(this.phi ?? 0, -0.9, 0.9) * 0.42 : 0;
    if (Math.abs(ang) > 1e-3) {
      tq.setFromAxisAngle(board ? _ax.set(1, 0, 0) : _ax.set(0, 0, 1), board ? ang * Math.sign(open || 1) * -0.5 : ang);
      P.pelvis.premultiply(tq);
    }
    P.pelvis.premultiply(tq.setFromAxisAngle(AZ, LO.rul * DEG * hvil)); // hoften op over hvilebenet
    P.pelvis.multiply(tq.setFromAxisAngle(AY, pelYaw));
    const cy = Math.cos(pelYaw),
      sy = Math.sin(pelYaw),
      inPel = (x, z) => _ax.set(x * cy - z * sy, 0, x * sy + z * cy).normalize();
    P.spine.setFromAxisAngle(inPel(1, 0), -spiPitch);
    P.spine.premultiply(tq.setFromAxisAngle(inPel(0, 1), -LO.mod * DEG * hvil)); // og skuldrene den anden vej
    if (Math.abs(sA) > 1e-3) P.spine.premultiply(tq.setFromAxisAngle(inPel(-df, -dxF), sA * fw));
    // I sving lægger benene sig ned, mens overkroppen bliver hængende oprejst og drejer lidt senere end skiene.
    const sv = board || air || this.throwing ? 0 : clamp(this.phi ?? 0, -0.8, 0.8) * (1 - bu.s); // i en butter bærer hele kroppen ud over enden
    const ud = sv * this.svS >= 0 && Math.abs(sv) > Math.abs(this.svS);
    this.svM = damp(this.svM, sv, ud ? 3 : 12, dt);
    this.svS = damp(this.svS, this.svM, ud ? 3 : 12, dt); // først når svinget er sat, og væk igen med det samme i et kantskift
    this.svT = sv * this.svS < 0 || Math.abs(sv) < 0.12 ? 0 : this.svT + dt; // så længe har han ligget i svinget. I hurtige skift er der ikke tid til at hænge
    const op = this.svS * smooth(0.5, 1, this.svT);
    this.svR = damp(this.svR, op, Math.abs(op) > Math.abs(this.svR) ? 5 : 14, dt);
    if (Math.abs(this.svR) > 0.01) P.spine.premultiply(tq.setFromAxisAngle(inPel(0, 1), this.svR * SVR));
    P.spine.multiply(tq.setFromAxisAngle(AY, spiYaw + this.svS * SVY));
    this.airL = damp(this.airL ?? 0, air ? 1 : 0, 10, dt);
    P.ext = lerp(0.965, lerp(0.5, 0.36, this.airL), clamp(cr, -0.1, 1.02));
    P.comX = 0;
    P.comZ = 0;
    const foreT = this.grounded ? clamp(bu.fore, -1, 1) * 0.1 * (1 - bu.w) : 0;
    this.fore = damp(this.fore ?? 0, foreT, 8, dt);
    /* + = frem mod fartretningen. Bagud højst 19 cm: længere tilbage vipper skiene op på halerne, og så ligger trykket bag tyngdepunktet og bremser flippet. Målt på XXL: fuld pind gav rotation 23, nu 37. */
    const ku = smooth(0, 0.6, this.throwT / (this.thrDur ?? 0.3)),
      kickT = this.grounded
        ? this.throwing
          ? lerp((this.thrFrom?.fd ?? 0) * -0.1, Math.max(rs.y, board ? -1 : -0.7) * 0.27, ku)
          : this.fold * -0.1
        : 0;
    this.kick = damp(this.kick ?? 0, kickT, this.throwing ? 40 : 8, dt);
    const kick = this.kick; // Balancen langs skiene klares med kroppen selv: mål hvor tyngdepunktet er i forhold til fødderne, og flyt hoften (skiene er for lange til at vippe med).
    const des = (board ? 0 : this.fore * this.sw * df) + (board ? this.fore : 0) + kick - LO.bag * ro;
    if (this.grounded && !this.crashed) {
      const h = _g1.copy(this.travel).addScaledVector(this.skiN, -this.travel.dot(this.skiN)).normalize(),
        off = _g2.copy(r.com).sub(r.feet).dot(h),
        tilt =
          clamp(_g3.copy(this.aDes).dot(h) / Math.max(0.3, this.aDes.dot(this.skiN)), -0.5, 0.5) *
          0.75 *
          (this.throwing ? 0 : 1),
        e = off - (des + tilt),
        fresh = this.landT < 0.25 && this.landAir > 0.3 ? 0 : 1,
        vo = _g2.copy(r.vcom).sub(r.vfeet).dot(h);
      this.balI = clamp((this.balI ?? 0) - e * (this.throwing ? 0 : 3.2) * fresh * dt, -0.14, 0.14);
      this.balP = damp(this.balP ?? 0, clamp(-e * 0.9 - vo * 0.09 + tilt, -0.16, 0.16), 30, dt);
    } else {
      this.balI = damp(this.balI ?? 0, 0, 4, dt);
      this.balP = damp(this.balP ?? 0, 0, 10, dt);
    }
    const cz = des + clamp((this.balI ?? 0) + (this.balP ?? 0), -0.18, 0.18);
    P.comZ = -cz * df;
    P.comX = cz * dxF;
    // Sidebalance: hold tyngdepunktet over fødderne på tværs ved at skifte vægt mellem benene (bræt: tå og hæl).
    if (this.grounded && !this.crashed && !this.onRail) {
      const h2 = _g1.copy(this.right).addScaledVector(this.skiN, -this.right.dot(this.skiN)).normalize(),
        off = _g2.copy(r.com).sub(r.feet).dot(h2),
        tl =
          clamp(_g3.copy(this.aDes).dot(h2) / Math.max(0.3, this.aDes.dot(this.skiN)), -0.5, 0.5) * 0.75 +
          LO.side * hvil * df,
        vo = _g2.copy(r.vcom).sub(r.vfeet).dot(h2),
        e = off - tl;
      this.balL = damp(this.balL ?? 0, clamp(-e * 0.3 - vo * 0.04 + tl * 0.2, -0.12, 0.12), 30, dt);
    } else this.balL = damp(this.balL ?? 0, 0, 12, dt);
    P.comX += this.balL * df;
    P.comZ += this.balL * dxF;
    P.maxFlex = 0.47;
    bu.krop(P);
    // luft: benene kan drejes/vippes i forhold til overkroppen (indre kræfter)
    const ld = air ? (this.near ?? 0) : 0;
    this.legYaw = damp(this.legYaw, air ? (this.legYawT ?? 0) : 0, lerp(9, 16, ld), dt);
    this.legPitch = damp(this.legPitch, air ? (this.legPitchT ?? 0) : 0, air ? lerp(8, 16, ld) : 5, dt);
    this.legRoll = damp(this.legRoll, air ? (this.legRollT ?? 0) : 0, air ? lerp(8, 18, ld) : 6, dt);
    if (air || Math.abs(this.legYaw) + Math.abs(this.legPitch) + Math.abs(this.legRoll) > 0.01) {
      tq.setFromAxisAngle(AY, -this.legYaw * 0.5);
      P.pelvis.premultiply(tq);
      tq.setFromAxisAngle(AY, -this.legYaw * 0.5);
      P.spine.premultiply(tq);
      tq.setFromAxisAngle(AX, -this.legPitch);
      P.pelvis.premultiply(tq);
      tq.setFromAxisAngle(AZ, -this.legRoll);
      P.pelvis.premultiply(tq);
      if (air) {
        P.comZ = -Math.sin(this.legPitch) * 0.45 * (1 - ld) - 0.03 * ld * df;
        P.comX += Math.sin(this.legRoll) * 0.45 * (1 - ld);
      }
    }
    // Fødder. I et sving ligger sneen skråt i forhold til skiene: inderbenet bøjes og yderbenet strækkes, så begge ski bærer.
    const fl = r.footLocal,
      sn = _g1.copy(this.nS).applyQuaternion(_q3.copy(this.qF).conjugate()),
      onS = this.grounded && !this.onRail && !this.throwing && sn.y > 0.5 ? 1 : 0;
    this.nF.x = damp(this.nF.x, onS * (this.hjaelp.trin() ?? sn.x / Math.max(0.5, sn.y)), 14, dt);
    this.nF.z = damp(this.nF.z, (onS * sn.z) / Math.max(0.5, sn.y), 14, dt);
    for (let i = 0; i < 2; i++) {
      const sg = i ? 1 : -1,
        fo = P.foot[i];
      let x = fl[i].x,
        z = 0,
        y = 0,
        yaw = fl[i].yaw,
        roll = 0;
      if (!board) {
        const sp2 = this.spread;
        x += sg * Math.max(0, sp2) * 0.22;
        z += sg * (this.scissor() * 0.16 + this.fodS * LO.fod); // den frie fod lidt foran
        yaw += -sg * Math.max(0, sp2) * 0.18 + -sg * Math.min(0, sp2) * -0.0;
        if (sp2 < 0) {
          x -= sg * -sp2 * 0.1;
          z += sg * -sp2 * 0.14;
          y += sg * -sp2 * 0.05;
        }
        x = lerp(x, sg * this.hjaelp.smal, this.hjaelp.saml); // 50-50: fødderne sammen, så begge ski er på railet
      }
      if (!board) y += clamp(-(this.nF.x * x + this.nF.z * z), -0.2, 0.2);
      fo.p.set(x, y, z);
      fo.q.setFromAxisAngle(AY, yaw);
      if (roll) fo.q.multiply(tq.setFromAxisAngle(_ax.set(0, 0, 1), roll));
    }
    this.#arms(dt, input, air, rs, k);
    this.#reachPose(dt, input, air);
    this.#head(dt, air);
    // bækkenets ønskede stilling i verden: som planlagt i forhold til sneen, uanset hvordan skier og ben giver sig
    _g1
      .copy(n)
      .multiplyScalar(Math.cos(this.phi ?? 0))
      .addScaledVector(this.right, Math.sin(clamp(this.phi ?? 0, -1.1, 1.1)))
      .normalize();
    _g2.copy(this.skiF).addScaledVector(_g1, -this.skiF.dot(_g1)).normalize();
    _g3.crossVectors(_g2, _g1).normalize();
    this.qT.setFromRotationMatrix(_m.makeBasis(_g3, _g1, _g2.negate()));
    if (board) this.qT.multiply(_q2.setFromAxisAngle(AY, -r.boardYaw));
    bu.hofte(P);
    this.qT.multiply(P.pelvis);
    bu.ramme(P);
    this.folden.krop(P);
    r.pose.solve(P, 2);
    if (!this.crashed) r.target(r.pose, (this.ankleCmd ?? 0) + bu.ankel());
    // ---- styrke
    const over = this.grounded && this.#pastLip();
    this.over = over;
    const soaking = !air && this.landAir > 0.3 && this.landT < 1.1 && this.popT <= 0,
      legs = air ? lerp(0.75, 1.1, Math.max(this.grabW[0], this.grabW[1])) : over ? 0.45 : 1;
    // Landing: benene bremser med jævn kraft hele vejen ned (m·v²/2d plus vægten). Et næsten strakt ben er ellers så stift, at kroppen får et hug og kastes op igen.
    let kneeNm;
    if (soaking && this.landT < 0.45 && !this.crashed) {
      const vd = Math.max(0, _g1.copy(r.vfeet).sub(r.vcom).dot(this.n)),
        l = (r.sk.thigh + r.sk.shin) / 2;
      let th = 0;
      for (const p of [8, 11]) th += Math.acos(clamp(r.axis(p, 1, _g2).dot(r.axis(p + 1, 1, _g3)), -1, 1)) / 2;
      const way = Math.max(0.05, 2 * l * Math.cos(th / 2) - 0.42 * r.sk.k),
        F = r.totalNow * (tw.gravity * 1.15 + (vd * vd) / (2 * way));
      kneeNm = lerp((F / 2) * l * Math.sin(Math.max(0.3, th) / 2), 900, smooth(0.25, 0.45, this.landT));
    }
    this.kneeNm = kneeNm;
    const bkL = this.grounded && !this.onRail ? (this.brakeL ?? 0) : 0; // under opbremsning er benene bløde og godt dæmpede, ellers hopper skiene hen over sneen
    // Armene er kun spændte, når de arbejder. Ellers hænger de løst og svinger med kroppen.
    const loes = !this.crashed
      ? lerp(
          0.45,
          1,
          Math.max(
            this.throwing || this.throwT < 0.45 || this.arme.hjem ? 1 : 0,
            this.railS,
            clamp(Math.hypot(rs.x, rs.y) * 1.4, 0, 1) * (air ? 0.5 : 1),
            Math.abs(this.armTilt ?? 0),
          ),
        )
      : 1;
    const mult = {
      kneeNm,
      hipK: !board && !soaking && bkL > 0.01 ? 1 : undefined, // på ski holder hofterne fødderne samlet, og kun knæene giver efter
      spine: 1,
      hip: legs,
      knee: legs,
      ankle: over ? 0.12 : air ? 0.8 : 1,
      // landing: blød fjeder og hård dæmpning, så benene bremser faldet i stedet for at sende det tilbage
      legK: soaking ? lerp(0.32, 1, smooth(0.3, 1.1, this.landT)) : lerp(1, 0.2, bkL),
      legD: soaking ? lerp(4.2, 1.9, smooth(0.45, 1.0, this.landT)) : air || this.popT > 0 ? 1 : lerp(1.9, 3, bkL),
      neck: 1,
      armL: r.grab[0] ? 0.35 : this.reach[0] ? 1.6 : loes,
      armR: r.grab[1] ? 0.35 : this.reach[1] ? 1.6 : loes,
    };
    mult.albueL = this.arme.albue(0);
    mult.albueR = this.arme.albue(1);
    bu.styrke(mult);
    this.folden.styrke(mult);
    const tone = this.crashed ? lerp(0.32, 0.07, smooth(0, 0.35, this.crashT)) : 1;
    r.strength(tone, tw, this.crashed ? {} : mult);
    this.#balance(dt, input, lean, brake);
    this.#crashCheck(dt);
    this.phase = this.crashed
      ? 'crash'
      : air
        ? 'air'
        : this.onRail
          ? 'rail'
          : this.throwing
            ? 'throw'
            : inWind > 0.3
              ? 'windup'
              : 'ride';
  }
  /** På vej mod et rail eller et hop. Al hjælp omkring rails ligger i railhjaelp.js. */
  #railPlan(dt, input) {
    this.steerRail = 0;
    this.lige = null;
    this.railSide = null;
    this.linjeHd = undefined;
    this.hjaelp.tick(dt, input);
    if (!this.grounded || this.onRail || this.crashed) return;
    this.#linje(input);
    this.hjaelp.sigt(input);
  }

  /**
   * På vej mod de skulpterede hop: ret ind, så skiene står midt på noget og ikke på kanten mellem to ting.
   * Er banen op mod et afsæt lige foran, styrer han ind på den. Er han først kørt op på bordet ved siden af, holder han afstand til kanten ned mod den, og det samme gælder bordets egne kanter.
   * Styrer spilleren selv, bestemmer han.
   */
  #linje(input) {
    const T = this.terrain,
      L = T.laeber ?? [];
    this.#ligeUd(input);
    if (!T.kickers.length || this.throwing || this.speed < 5) return;
    const help =
      Math.min(1, this.tw.railLock) *
      (1 - smooth(0.15, 0.5, Math.abs(input.lean))) *
      (1 - input.brake) *
      (1 - this.butter.s) *
      smooth(0.5, 1, this.railT) *
      smooth(0.35, 0.8, this.landT); // først når han står fast efter en landing eller et rail
    if (help <= 0.01) return;
    const p = this.r.feet,
      v = this.r.vcom,
      hd = Math.atan2(v.x, -v.z);
    let bd = 1e9,
      goal = 0, // hvor han vil hen, målt på tværs fra, hvor han er
      dist = 0, // og hvor langt der er til, at han skal være der
      yaw = 0,
      slut = 9,
      roer = false; // ligger der et langt rør bag hoppet, og er han på vej lige mod det?
    for (const k of L) {
      const dx = p.x - k.x0,
        ds = -p.z - k.s0,
        u = dx * k.n + ds * k.c;
      if (u < -45 || k.L - u < (k.o.midt ? 0.3 : 3)) continue;
      const lat = dx * k.c - ds * k.n,
        e = Math.abs(lat) - k.halfW,
        sk = lat < 0 ? k.skV : k.skH; // er der et bord ved siden af banen, og hvor bred er skrænten op til det?
      const yderst = !sk && !(lat < 0 ? k.naboV : k.naboH); // yderst ved blokken: enten ind på banen eller ud i sidesporet, aldrig op ad siden
      if (e > (sk ? sk + (k.o.ud ?? 0.8) : yderst ? 6 : 4.2)) continue;
      const d = Math.max(e, 0) + Math.max(0, -u) * 0.02;
      if (d >= bd) continue;
      // er han nærmest banen, skal han ned i den. Ellers skal han helt op på bordet, forbi skrænten
      const op = sk > 0 && e > sk * 0.5,
        midt = !!k.o.midt && Math.abs(lat) < 1.6, // `midt`: der ligger et rør bag hoppet, så kører han næsten midt på, holder han midten
        inde = midt ? 0.02 : Math.max(0.4, k.halfW - (e > 0 ? 1.2 : 1.7));
      bd = d;
      roer = midt;
      goal =
        yderst && e > 2.2
          ? Math.sign(lat) * (k.halfW + 8) - lat
          : op
            ? Math.sign(lat) * (k.halfW + sk + (k.o.ud ?? 0.8)) - lat
            : clamp(lat, -inde, inde) - lat;
      dist = yderst && e > 0 ? 20 : e > 0 ? Math.max(8, k.L * 0.3 - u) : Math.max(7, (k.L - u) * 0.4);
      yaw = k.yaw;
      slut = k.L - u;
      if (midt) dist = Math.max(dist, Math.min(slut + 12, 24)); // sigter efter landingen på røret og ikke kun efter kanten
    }
    if (bd > 1e8) {
      // bordets yderkant: hold 2,5 m ind fra den
      for (const f of T.former) {
        if (f.type !== 'bord' || f.o.huck === false) continue;
        const dx = p.x - f.x0,
          ds = -p.z - f.s0,
          u = dx * f.n + ds * f.c;
        if (u < -40 || u > f.kn - 3) continue;
        const lat = dx * f.c - ds * f.n - (f.R ? (u * u) / (2 * f.R) : 0),
          m = (f.a0 + f.b0) / 2,
          w = (f.b0 - f.a0) / 2,
          e = Math.abs(lat - m) - (w - 2.5);
        if (e < 0 || e > (u < f.op * 0.25 ? 6 : 2.5)) continue;
        bd = e;
        goal = -Math.sign(lat - m) * e;
        dist = Math.max(8, f.op * 0.4 - u);
        yaw = f.yaw + (f.R ? u / f.R : 0);
        slut = f.kn - u;
        break;
      }
    }
    if (bd > 1e8) {
      // de gamle hop er blokke med stejle sider: kører han forbi ved siden af, holder han selv fri af dem i god tid
      for (const k of T.kickers) {
        if (!k.fri) continue;
        const dx = p.x - k.x0,
          ds = -p.z - k.s0,
          u = dx * k.n + ds * k.c,
          lat = dx * k.c - ds * k.n,
          a = Math.abs(lat);
        if (u < -48 || u > k.end || a < k.halfW + 4 || a > k.fri + 1) continue;
        bd = 0;
        goal = Math.sign(lat) * (k.fri + 2 - a);
        dist = Math.max(20, k.L - u);
        yaw = k.yaw;
        slut = 99;
        break;
      }
    }
    if (bd > 1e8) return;
    const e0 = Math.atan2(Math.sin(hd - yaw), Math.cos(hd - yaw));
    if (Math.abs(e0) > 0.3) return;
    const aim = clamp(goal / dist, -0.2, 0.2);
    // Drejningen klares af hældningen her. Retningsholderen må ikke lægge sit eget oveni, for så ligger han for langt nede. Først ved kanten holder den ham lige.
    this.linjeHd = slut < 9 || Math.abs(goal) < 0.25 ? yaw + (roer ? aim : 0) : hd;
    if (roer)
      this.steerRail = clamp((aim - e0) * 9, -0.09, 0.09) * help * smooth(LIGE.fra - 1, LIGE.fra + 0.5, slut); // små, hurtige rettelser. De sidste meter holder #ligeUd skiene lige
    else this.steerRail = (clamp((aim - e0) * 2.4, -0.24, 0.24) * help * smooth(3, 8, slut)) / Math.max(1, this.loadF); // i bunden af en dal vejer han det dobbelte, og så kan benene ikke også bære et sving
  }

  /**
   * Et kast skubber ham 0,1-0,3 m/s til siden på vej op ad hoppet. I luften bliver det til op til en halv meter, og et langt rør er kun 0,25 m til hver side.
   * Ligger der et rør bag hoppet, og er han lige ud for det, holder han igen med fødderne, så han flyver lige ud. Det trækker ham ikke ind mod røret.
   */
  #ligeUd(input) {
    const help =
        Math.min(1, this.tw.railLock) *
        (1 - smooth(0.15, 0.5, Math.abs(input.lean))) *
        (1 - input.brake) *
        (1 - this.butter.s), // rører han venstre pind, bestemmer han selv
      p = this.r.com;
    if (help <= 0.01) return;
    for (const k of this.terrain.laeber ?? []) {
      if (!k.o.midt) continue;
      const dx = p.x - k.x0,
        ds = -p.z - k.s0,
        u = dx * k.n + ds * k.c,
        lat = dx * k.c - ds * k.n;
      if (u < k.L - LIGE.fra || u > k.L + 0.5 || Math.abs(lat) > 0.6) continue;
      const v = this.r.vcom,
        sp = Math.max(5, Math.hypot(v.x, v.z)),
        vl = v.x * k.c + v.z * k.n,
        maal = clamp(-lat / 1.6, -0.08, 0.08); // svævet er ca. 1,6 s
      // Skiene har fat i sneen, så det er deres retning, der bestemmer, hvor han ryger hen. Jo hårdere tryk, jo hurtigere virker det.
      this.lige = {
        hd:
          k.yaw + clamp((maal + ((maal - vl) * LIGE.ret) / Math.sqrt(Math.max(1, this.loadF))) / sp, -LIGE.hd, LIGE.hd),
        w: help,
      };
      this.railSide = { x: k.c, z: k.n, v: maal, w: help, max: LIGE.skub, g: LIGE.skubG };
      return;
    }
  }

  /** Er støvlerne ude over kanten, mens halen stadig rører? */
  #pastLip() {
    const r = this.r,
      k = this.lipK;
    if (this.lip?.k.kind === 'kicker') {
      this.lipK = this.lip.k;
      this.lipSeen = this.time;
    }
    if (!k || this.time - (this.lipSeen ?? -9) > 0.35) return false;
    const u = (r.feet.x - k.x0) * k.n + (-r.feet.z - k.s0) * k.c;
    return u > k.L - 0.12 - (this.lead ?? 0);
  }
  scissor() {
    return this.grounded && !this.crashed ? clamp(this.phi ?? 0, -1, 1) * 0.35 * this.sw : 0;
  }

  /** Hvor lang tid er der til kanten af det hop, vi kører op ad? */
  #lipAhead() {
    const { r, terrain } = this;
    this.lip = null;
    if (!this.grounded) return;
    const S = terrain.sample(r.feet.x, r.feet.z, _s2),
      k =
        S.ramp && S.k
          ? S.k
          : terrain.knaek?.length && this.landT > 0.45 && this.railT > 0.5
            ? terrain.knaekVed(r.feet.x, -r.feet.z)
            : null; // uden et afsæt kan et knæk også være noget at sætte af på (knuckle huck), når han står ordentligt
    if (!k) return;
    const u = (r.feet.x - k.x0) * k.n + (-r.feet.z - k.s0) * k.c,
      vu = r.vcom.x * k.n - r.vcom.z * k.c;
    if (vu < 1.5) return;
    // på et bræt er det den forreste fod, der når kanten først: afsættet skal være færdigt der
    this.lead =
      r.gear === 'board'
        ? r.stance.width * (this.throwing || Math.hypot(this.wind.x, this.wind.y) > 0.15 ? 0.7 : 1.2)
        : 0;
    const t = (k.L - u - this.lead) / vu;
    if (k.L - u < 0) return;
    this.lip = { t: Math.max(t, 0.004), k };
    if (t < 0.45) {
      const e = 0.4,
        th = Math.atan(
          (terrain.height(k.lip.x - k.n * 0.05, k.lip.z + k.c * 0.05) -
            terrain.height(k.lip.x - k.n * e, k.lip.z + k.c * e)) /
            (e - 0.05),
        ),
        s = this.speed,
        pop = 0.9,
        hv = s * Math.cos(th) - pop * Math.sin(th);
      this.lip.pred = ballistic(
        terrain,
        { x: k.lip.x, y: k.lip.y + 0.05, z: k.lip.z },
        { x: k.n * hv, y: s * Math.sin(th) + pop * Math.cos(th), z: -k.c * hv },
        0.004,
        1 / 40,
        5,
      );
      this.lip.th = th;
    }
  }

  /** Forudsiger landingen ud fra tyngdepunktets bane. */
  #predict(dt) {
    this.predT = (this.predT ?? 0) - dt;
    const r = this.r;
    if (this.pred && this.predT > 0) {
      this.pred.t -= dt;
      return;
    }
    this.predT = 0.05;
    const f = r.feet,
      p = { x: r.com.x, y: r.com.y, z: r.com.z };
    const clear = clamp(r.com.y - f.y, 0.35, 1.0) * 0.85 + 0.12;
    let b = ballistic(this.terrain, p, r.vcom, 0.004, 1 / 40, 5, clear);
    this.pred = b;
    this.railNear = null;
    // lander vi på et rail?
    for (const rl of this.terrain.rails) {
      const T = Math.min(b.t + 0.05, 1.6);
      for (let t = 0.03; t < T; t += 0.03) {
        const x = p.x + r.vcom.x * t,
          z = p.z + r.vcom.z * t,
          y = p.y + r.vcom.y * t - 4.905 * t * t - clear + 0.1;
        if (-z < rl.smin - 0.3 || -z > rl.smax || x < rl.xmin - 0.7 || x > rl.xmax + 0.7) continue;
        let q = null;
        for (const g of rl.seg) {
          const a = (x - g.ax) * g.dx + (z - g.az) * g.dz;
          if (a >= -0.3 && a <= g.l + 0.05) {
            q = g;
            break;
          }
        }
        if (!q) continue;
        const a = (x - q.ax) * q.dx + (z - q.az) * q.dz,
          top = q.ay + q.dy * a,
          lat = (x - q.ax) * -q.dz + (z - q.az) * q.dx;
        if (y <= top + 0.02 && y > top - 0.45 && this.hjaelp.rammer(rl, lat)) {
          const hd = Math.hypot(q.dx, q.dz);
          this.railNear = { t, rail: rl, seg: q, lat };
          this.pred = { ...b, t, x, y: top, z, nx: (-q.dx / hd) * q.dy, ny: hd, nz: (-q.dz / hd) * q.dy, rail: true };
          return;
        }
      }
    }
  }

  /** Form i luften. Alt her flytter kun kroppen indbyrdes: impulsmomentet er det, afsættet gav. */
  #airShape(dt, input, btn) {
    const { r, tw } = this,
      board = r.gear === 'board',
      p = this.pred,
      T = Math.max(0.05, p?.t ?? 1),
      w = r.wb,
      L = r.L;
    let tuck = 0.26,
      arms = this.flipAir ? 0.35 : 0.75; // i lige luft er der intet at styre, så hænger de bare
    const grabbing = this.reach[0] || this.reach[1];
    if (p && !p.none && !p.rail) btn *= 1 - smooth(0.45, 0.2, T) * Math.min(1, tw.reflex * 1.25); // stræk benene ud mod sneen, også når knappen holdes
    // egne ønsker
    if (btn > 0.05) tuck = Math.max(tuck, btn);
    if (grabbing) tuck = Math.max(tuck, 0.6);
    this.legYawT = 0;
    this.legPitchT = 0;
    this.legRollT = 0;
    const free = grabbing ? 0 : 1;
    this.legYawT += free * -input.lean * 0.75 * (input.lean * input.lean > 0.02 ? 1 : 0) * this.hjaelp.fri; // pinden, der fik ham af railet, må ikke også dreje skiene, før de er fri af det
    this.legPitchT += free * input.fore * 0.35;
    // refleks: vælg form, så rotationen passer med landingen
    const rx = tw.reflex;
    if (p && !p.none && this.airT > 0.05 && rx > 0) {
      const body = r
          .axis(2, 1, _t)
          .add(r.axis(0, 1, _t2))
          .normalize(),
        nl = _t2.set(p.nx, p.ny, p.nz),
        vl = _t3.set(p.vx ?? r.vcom.x, 0, p.vz ?? r.vcom.z).normalize();
      // flip: rotation om tværaksen
      const ax = _ax.crossVectors(UP, vl).normalize().negate(); // tværs af banen: + = forlæns
      const wf = w.dot(ax),
        wa = w.dot(body);
      this.wflip = wf;
      // Kropslinjen (fødder til bryst, plus skiene) kredser om impulsmomentet L. Er L skæv i forhold til kroppen, er det et flip eller en cork.
      const Lm = Math.max(1e-6, L.length()),
        lh = _g1.copy(L).divideScalar(Lm),
        bx = _t4
          .set(r.pos[6] - r.feet.x, r.pos[7] - r.feet.y, r.pos[8] - r.feet.z)
          .normalize()
          .addScaledVector(this.skiN, 0.6)
          .normalize(),
        al = bx.dot(lh),
        ws = w.dot(bx), // drejning om kropslinjen. Overkroppens egen akse duer ikke: i et greb er den foldet næsten vandret
        Lt = Lm * Math.sqrt(Math.max(0, 1 - al * al)),
        // Flip eller spin afgøres i afsættet, for impulsmomentet er det samme hele vejen. I et greb er kroppen foldet, og så kan linjen fra fødder til bryst ikke bruges til det.
        flipping = (this.flipAir =
          this.airT < 0.1 || this.flipAir === undefined ? Lt > 15 && Lt > 0.5 * Lm : this.flipAir);
      this.flipping = flipping;
      (this.lineB ??= V()).copy(bx);
      (this.lineT ??= V()).copy(nl);
      if (!flipping) {
        this.openIn = undefined;
      }
      if (flipping) {
        // hvor langt er der rundt om L, til kropslinjen passer med landingens normal?
        const bp = _g2.copy(bx).addScaledVector(lh, -al),
          np = _g3.copy(nl).addScaledVector(lh, -nl.dot(lh)),
          rate = lh.dot(_g4.crossVectors(bp, _t5.crossVectors(w, bx))) / Math.max(1e-3, bp.lengthSq());
        let go = Math.atan2(lh.dot(_g4.crossVectors(bp, np)), bp.dot(np));
        go -= Math.min(0.2, Lt * 0.006); // sigt lidt under: resten af rotationen kører videre et øjeblik efter touchdown
        if (go < -0.35) go += 2 * Math.PI;
        // hvor mange omgange kan kroppen nå? Vælg det antal, der kræver den mest naturlige form, og hold fast i valget.
        const left = Math.max(0.08, T - 0.16); // kroppen strækkes ud til sidst og drejer langsommere, så regn med lidt mindre tid
        // Vælg den rest, kroppen kan nå mellem helt strakt og helt samlet, og hold fast i valget. Er der drejet lidt for langt, strækker han sig og lander det
        // i stedet for at gå efter en hel omgang mere, som der ikke er tid til.
        const mk = r.inertiK,
          slow = Lt / (15 * mk),
          a0 = slow * left,
          a1 = (Lt * left) / (6 * mk);
        let rest = go,
          best = Infinity;
        for (let q = go > 2.6 ? -1 : 0; q < 6; q++) {
          const A = go + q * 2 * Math.PI,
            err = A < a0 ? a0 - A : A > a1 ? A - a1 : 0,
            cost =
              err * 2.5 +
              0.5 * Math.abs(Math.log((Lt * left) / Math.max(0.1, A) / mk / (btn > 0.6 ? 7 : 10))) +
              (this.rest !== undefined && Math.abs(A - this.rest) > 1.2 ? 0.35 : 0);
          if (cost < best) {
            best = cost;
            rest = A;
          }
        }
        this.rest = rest;
        const need = Math.max(0.05, rest) / left,
          ratio = clamp(rate > 0.3 ? need / rate : 1, 0.2, 4);
        this.flipNeed = ratio;
        this.openIn = rest - a0 - 0.2 * Math.max(0, rate - slow); // så meget er der tilbage at give af, hvis kroppen begynder at folde sig ud nu
        // Så stor skal kroppens inerti være for at nå rundt: 17 er helt strakt og 7,5 helt samlet. Resten rettes lidt ad gangen.
        const In = Lt / need / mk;
        if (this.airT < 0.12) this.tuckI = 0;
        this.tuckI = clamp((this.tuckI ?? 0) + (ratio - 1) * dt, -0.5, 0.5);
        this.tuckR = clamp((17 - In) / 9.5 + this.tuckI, 0, 1);
        this.grabI = damp(this.grabI ?? 8, clamp((Lm / need / mk) * (1 - 0.6 * this.tuckI), 4, 11), 9, dt); // i et greb styres farten på rotationen med, hvor strakt grebet holdes
        tuck = grabbing ? Math.max(tuck, this.tuckR) : lerp(tuck, this.tuckR, rx);
        if (btn > 0.6) tuck = Math.max(tuck, btn);
        arms = lerp(arms, this.tuckR, 0.7);
        const fr = r.axis(0, 2, _g3).negate(),
          sd = Math.sign(lh.dot(fr));
        if (this.airT < 0.03) this.drift = 0;
        const wl0 = w.dot(bx); // drejning om linjen fra fødder til bryst. Overkroppens egen akse duer ikke, den er bøjet forover.
        this.drift += wl0 * dt;
        // Et rent flip skal ikke dreje om kroppens længdeakse. Når benene samles, bliver kroppen skæv og begynder at dreje. Det retter rytteren med armene:
        // de svinges frem eller tilbage, resten af kroppen vipper modsat, og drejningen dør. Impulsmomentet er det samme hele vejen.
        const clean =
          this.throwDir && Math.abs(this.throwDir.x) < 0.25 && Math.abs(input.tx) < 0.5 ? rx * (grabbing ? 0 : 1) : 0;
        const fix = clean * sd * clamp(-0.6 + wl0 + 3 * this.drift, -1.7, 1.7);
        this.armTilt = fix;
        this.legPitchT += fix * 0.2;
      } else if (Lt > 1 && Math.abs(al) < 0.75) {
        this.armTilt = 0;
        // Rolig rotation (lige luft og grabs): saml benene for at nå rundt, stræk dig for at bremse. Samme regnestykke, uden hele omgange.
        const bp = _g2.copy(bx).addScaledVector(lh, -al),
          np = _g3.copy(nl).addScaledVector(lh, -nl.dot(lh)),
          rate = lh.dot(_g4.crossVectors(bp, _t5.crossVectors(w, bx))) / Math.max(1e-3, bp.lengthSq()),
          go = Math.atan2(lh.dot(_g4.crossVectors(bp, np)), bp.dot(np)),
          ratio = clamp(rate > 0.05 ? go / Math.max(0.12, T - 0.12) / rate : 1, -0.5, 3);
        this.flipNeed = ratio;
        this.tuckR = clamp((this.tuckR ?? 0.4) + (ratio - 1) * 4 * dt, 0, 1);
        if (!grabbing) tuck = Math.max(btn * (1 - rx * smooth(0.95, 0.6, ratio)), lerp(0.02, 0.8, this.tuckR)); // drejer man for hurtigt, strækkes kroppen, også når knappen holdes
      } else this.tuckR = 0.4;
      const axq = _g4.copy(this.lineB);
      this.wspin = ws;
      this.spun = this.airT < 0.03 ? 0 : (this.spun ?? 0) + Math.abs(ws) * dt;
      if (Math.abs(ws) > 1.4) {
        // spin: skiene skal pege langs (eller stik imod) farten i landingen
        const h = _t4.copy(this.skiF).projectOnPlane(axq).normalize(),
          t = _t5
            .copy(p.rail ? _t5.set(p ? (this.railNear?.seg.dx ?? vl.x) : vl.x, 0, this.railNear?.seg.dz ?? vl.z) : vl)
            .projectOnPlane(axq)
            .normalize();
        let d = Math.atan2(_t6.crossVectors(h, t).dot(axq), h.dot(t));
        const dir = Math.sign(ws),
          step = p.rail ? Math.PI / 2 : Math.PI;
        d = d * dir - Math.min(0.3, Math.abs(ws) * 0.04);
        const now = Math.abs(ws) * Math.max(0.05, T - 0.05);
        while (d < 0) d += step;
        let best = d,
          bc = Infinity;
        for (let q = d; q < now * 1.9 + step; q += step) {
          // Arme og ben kan ændre farten ca. 15 %, og hofterne kan tage en halv radian til sidst. Alt ud over det er en omgang, han ikke kan nå.
          const e = q - now,
            l = Math.abs(Math.log(Math.max(0.05, q - clamp(e, -0.8, 0.8)) / Math.max(0.05, now))),
            cost =
              Math.max(0, l - 0.15) * 6 +
              l +
              Math.abs(Math.log(q / Math.max(0.05, now))) * 0.4 +
              (this.spinGoal && !flipping
                ? ((p.rail ? 1.5 : 0.3) * Math.abs(q + (this.spun ?? 0) - this.spinGoal)) / Math.PI
                : 0);
          if (cost < bc) {
            bc = cost;
            best = q;
          }
        }
        const ratio = best / Math.max(0.1, now);
        this.spinNeed = ratio;
        if (!flipping)
          this.grabI = damp(
            this.grabI ?? 4,
            clamp((Math.abs(L.dot(this.lineB)) * Math.max(0.1, T - 0.05)) / best / r.inertiK, 2.8, 6),
            9,
            dt,
          ); // i et greb: så samlet, at omgangen går op
        // Så stor skal kroppens inerti være, for at omgangen går op præcis i landingen. Armene findes ud fra det: ude bremser de spinnet, inde går det hurtigere.
        const In = (Math.abs(L.dot(this.lineB)) * Math.max(0.1, T - 0.04)) / best / r.inertiK;
        this.armR = flipping
          ? clamp((this.armR ?? 0.45) + (ratio - 1) * 5 * dt, 0, 1)
          : damp(this.armR ?? 0.77, armFor(board, In), 7, dt);
        this.tukS = damp(this.tukS ?? 0, smooth(1.0, 1.12, In / ARME[board ? 'board' : 'ski'][0]), 6, dt); // kan armene ikke bremse nok, hjælper det at trække benene op
        arms = lerp(arms, this.armR, rx);
        if (!grabbing && !flipping) tuck = lerp(tuck, 0.2 + 0.25 * this.armR + 0.4 * this.tukS, 0.6 * rx);
      } else this.armR = 0.77;
      // sidste stykke: ret skiene ind efter landingen med hofter og ryg, og stræk benene mod sneen
      const near = smooth(0.5, 0.2, T) * Math.min(1, rx * 1.25);
      this.near = near;
      if (T < 0.6 && !this.crashed) {
        // Retning ved landing: kroppen drejer videre, så regn ud hvor skiene peger, når de rammer, og lad hofterne tage resten.
        // Benene vejer omtrent det samme som overkroppen om denne akse, så kun ca. halvdelen af drejningen i hoften bliver til retning.
        const nose = _t4.copy(this.skiF).projectOnPlane(nl).normalize(),
          want = p.rail && this.railNear ? _t5.set(this.railNear.seg.dx, 0, this.railNear.seg.dz) : _t5.copy(vl);
        want.projectOnPlane(nl).normalize();
        const wn = w.dot(nl);
        let e = Math.atan2(_t6.crossVectors(nose, want).dot(nl), nose.dot(want)) - wn * Math.max(0, T - 0.02);
        if (p.rail) e = this.hjaelp.ben(e, wn);
        else e -= Math.round(e / Math.PI) * Math.PI;
        e -= Math.sign(wn) * Math.min(0.25, Math.abs(wn) * 0.035); // lidt under omgang, for resten kører videre i sneen
        this.headErr = e;
        this.legYawT = lerp(
          this.legYawT,
          clamp(this.legYaw + e * (Math.abs(wn) > 1.5 ? 1.7 : 1), -1.1, 1.1),
          smooth(0.6, 0.32, T) * Math.min(1, rx * 1.25),
        );
        // skiene skal ligge fladt mod landingen: drej benene i hofterne både på langs og på tværs (med lidt forspring for bevægelsen)
        const lead = Math.min(T, 0.07),
          wl = w.length(),
          su = _t4.copy(this.skiN);
        if (wl > 0.1) su.applyAxisAngle(_t5.copy(w).divideScalar(wl), wl * lead);
        const rv = _t6.crossVectors(su, nl),
          s = rv.length();
        if (s > 1e-4) rv.multiplyScalar(Math.atan2(s, su.dot(nl)) / s);
        rv.applyQuaternion(_q3.copy(this.qF).conjugate());
        this.legPitchT = lerp(this.legPitchT, clamp(this.legPitch + rv.x, -0.75, 0.75), near);
        this.legRollT = lerp(this.legRollT, clamp(this.legRoll + rv.z, -0.5, 0.5), near);
        const open = flipping ? smooth(0.24, 0.1, T) : near;
        if (!grabbing || T < 0.2) tuck = lerp(tuck, 0.2, open);
        arms = lerp(arms, 0.5, open);
      }
    } else {
      this.tuckR = 0.5;
      this.armR = 0.77;
      this.tukS = 0;
      this.grabI = this.lineP = undefined;
      this.near = 0;
      this.rest = this.flipAir = undefined;
      this.armTilt = this.drift = 0;
    }
    if (tw.airControl > 0) this.airPush = { yaw: -input.tx * 9 * tw.airControl, pitch: input.ty * 7 * tw.airControl };
    else this.airPush = null;
    if (this.armFix !== undefined) arms = this.armFix; // kun til kalibrering: tests/sim/armkal.mjs
    this.armsIn = damp(this.armsIn, arms, 10, dt);
    return this.folden.form(tuck);
  }

  /** Vælger greb ud fra hånd og pind, rækker ud og griber fast, når hånden når skien. */
  #grabs(dt, input, i, out) {
    const { r, tw } = this,
      board = r.gear === 'board',
      left = this.pred?.t ?? 9, // tid til landing
      sg = i ? 1 : -1,
      // Refleks: slip i tide til at rette sig op. Et greb, der svajer kroppen (Method), tager længere tid at komme ud af.
      out0 =
        tw.reflex > 0.05
          ? Math.min(
              0.4 * (this.airT + left),
              (0.42 + 0.2 * (this.grabKey[i]?.arch ?? 0)) * Math.min(1, tw.reflex * 1.25),
            )
          : 0,
      open = tw.reflex > 0.05 && this.airT > 0.2 && this.openIn !== undefined ? this.openIn : 9, // hvor meget rotation der er tilbage at give af
      btn = i ? input.handR : input.handL;
    if (btn < 0.2 || this.grounded) this.saved[i] = false;
    else if (this.grabKey[i] && (left < out0 || open < 0)) this.saved[i] = true; // sluppet i tide, og først klar igen, når spilleren selv har sluppet knappen
    // Holdes knappen for tidligt i et hurtigt flip, venter hånden på, at der er plads til at folde sig sammen.
    const want =
      btn > 0.35 &&
      !this.grounded &&
      !this.crashed &&
      this.airT > 0.04 &&
      !this.saved[i] &&
      (this.grabKey[i] || (left > out0 + 0.15 && open > -0.2));
    if (!want) {
      if (r.grab[i]) {
        r.letGo(i);
        this.event?.('slip-grab', { hand: i });
      }
      this.reach[i] = 0;
      this.grabKey[i] = null;
      this.pullT[i] = this.tweak[i] = null;
      return false;
    }
    if (!this.grabKey[i]) {
      const x = input.lean,
        y = input.fore,
        m = Math.hypot(x, y);
      let key = 'neutral';
      if (m > 0.4) {
        const side = x * sg,
          a = Math.atan2(y, side);
        if (board) {
          // Pinden peger mod den kant, hånden skal gribe i: tåsiden er højre for regular og venstre for goofy.
          // Forreste hånd hører til på hælkanten (Melon) og bageste på tåkanten (Indy), så den modsatte kant er at række over.
          const toe = x * (r.stance.goofy ? -1 : 1),
            over = (i === 0) !== !!r.stance.goofy ? toe : -toe;
          key =
            over > 0.45
              ? y > 0.45
                ? 'crossUp'
                : y < -0.45
                  ? 'crossDown'
                  : 'cross'
              : over < -0.6 && Math.abs(y) < 0.5
                ? 'away'
                : y > 0
                  ? 'up'
                  : 'down';
        } else
          key =
            side < -0.45
              ? y > 0.45
                ? 'crossUp'
                : y < -0.45
                  ? 'crossDown'
                  : 'cross'
              : side > 0.6 && Math.abs(y) < 0.5
                ? 'away'
                : a > 0
                  ? 'up'
                  : 'down';
      }
      const set = r.cfg.grabs ?? GRABS;
      let G;
      if (board) {
        const frontHand = (i === 0) !== !!r.stance.goofy;
        G = set.board[frontHand ? 'front' : 'back'][key];
      } else G = set.ski[key];
      // hvilken akse roterer kroppen om? Så findes der en stilling, hvor den er i balance om netop den
      let ak = 0;
      const Lm = r.L.length();
      if (Lm > 7) {
        const u = _g1.copy(r.L).applyQuaternion(_q3.copy(this.qF).conjugate());
        let b = 0;
        // I et spin er det altid kroppens længde. Hældningen fra kanten er på vej væk og må ikke bestemme, hvordan han folder sig.
        if (!this.flipping && Math.abs(this.wspin ?? 0) > 1.4) ak = 2;
        else
          for (let q = 1; q < AKSER.length; q++) {
            const d = Math.abs(u.dot(AKSER[q]));
            if (d > b) {
              b = d;
              ak = q;
            }
          }
      }
      this.grabKey[i] = { ...G, key, ak };
    }
    const G = this.grabKey[i];
    let si = 0,
      side = G.side;
    if (!board) {
      si = G.ski === 'same' ? i : 1 - i;
      side = G.side * (si ? 1 : -1);
    } else {
      side = G.side * (r.stance.goofy ? -1 : 1);
    } // bræt, regular: tåkant = højre kant i brættets ramme
    if (r.skis[si]?.released) return false;
    this.reach[i] = Math.min(1, this.reach[i] + dt * 8);
    // Tweak: når grebet sidder, trækker venstre pind det ud. Den slipper igen i tide til landingen.
    const tk = (this.tweak[i] ??= { x: 0, y: 0 }),
      // Han mærker trækket i fingrene og giver efter, før hånden ryger af. Efter et tab tweaker han ikke igen i samme hop.
      tm = r.grab[i] && !this.glap ? smooth(out0 + 0.05, out0 + 0.3, left) * smooth(620, 330, r.grab[i].top ?? 0) : 0;
    tk.x = damp(tk.x, input.lean * tm, 7, dt);
    tk.y = damp(tk.y, input.fore * tm, 7, dt);
    const lille = (v) => (Math.abs(v) < 0.04 ? 0 : v);
    this.grabP[i] = r.grabShape(i, G, si, side, G.ak, this.grabI, lille(tk.x), lille(tk.y));
    this.grabP[i].ak = G.ak;
    this.spreadT = G.spread ?? 0;
    const h = r.hand(i, _g1),
      p = r.skiPoint(si, G.along, side, _g2),
      d = h.distanceTo(p);
    this.grabDist = d;
    if (!r.grab[i]) {
      // hånden må gerne fange kanten i nærheden af det ønskede sted
      let best = d,
        ba = G.along;
      for (const o of [-0.16, -0.08, 0.08, 0.16]) {
        const a = clamp(G.along + o, -0.97, 0.97),
          e = h.distanceTo(r.skiPoint(si, a, side, _g3));
        if (e < best) {
          best = e;
          ba = a;
        }
      }
      this.pullT[i] = { si, along: ba, side, l: this.pullT[i]?.l };
      if (best < 0.11) {
        const gr = r.hold(i, si, ba, side);
        gr.name = G.navn;
        gr.key = G.key;
        gr.G = G;
        this.event?.('grab', { hand: i, navn: G.navn, afstand: best });
      }
    } else {
      const f = r.gripLoad(i, this.stepDt ?? 1 / 480);
      r.grab[i].t += dt;
      r.grab[i].f = damp(r.grab[i].f ?? f, f, 20, dt);
      r.grab[i].top = Math.max(r.grab[i].f, (r.grab[i].top ?? 0) - 260 * dt); // det hårdeste træk for nylig
      if (r.grab[i].f > 950 * tw.gripForce) {
        this.glap = true;
        r.letGo(i);
        this.grabKey[i] = null;
        this.event?.('slip-grab', { hand: i, kraft: f });
      }
    }
    r.local(2, p, out);
    return true;
  }

  /** Hele kroppen går med i grebet: bland den planlagte stilling over i den, hvor hånden kan nå skien. */
  #reachPose(dt, input, air) {
    const P = this.p,
      w = this.grabW;
    for (let i = 0; i < 2; i++) {
      const on = air && this.reach[i] > 0 && this.grabP[i];
      w[i] = on ? Math.min(1, w[i] + dt * 7.5) : damp(w[i], 0, 9, dt);
      if (w[i] < 0.004) w[i] = 0;
    }
    const tot = w[0] + w[1];
    // stil: med hånden på skien kan pinden trække grebet ud (tweak)
    const g = this.r.grab[0] || this.r.grab[1];
    this.tweakX = damp(this.tweakX, g ? clamp(input.lean, -1, 1) * 0.42 : 0, 6, dt);
    this.tweakY = damp(this.tweakY, g ? clamp(input.fore, -1, 1) * 0.3 : 0, 6, dt);
    if (tot <= 0) return;
    for (let i = 0; i < 2; i++) {
      const G = this.grabP[i];
      if (!w[i] || !G) continue;
      const s = smooth(0, 1, w[i]) * (i && w[0] ? w[1] / tot : 1);
      P.maxFlex = lerp(P.maxFlex, 0.64, s);
      P.ext = lerp(P.ext, G.ext, s);
      P.comX = lerp(P.comX, G.comX, s);
      P.comZ = lerp(P.comZ, G.comZ, s);
      P.pelvis.slerp(G.pelvis, s);
      P.spine.slerp(G.spine, s);
      for (let k = 0; k < 2; k++) {
        P.foot[k].p.lerp(G.foot[k].p, s);
        P.foot[k].q.slerp(G.foot[k].q, s);
      }
    }
    if (Math.abs(this.tweakX) + Math.abs(this.tweakY) > 0.005) {
      _q.setFromAxisAngle(AY, this.tweakX);
      P.pelvis.premultiply(_q);
      _q.setFromAxisAngle(AX, -this.tweakY);
      P.pelvis.premultiply(_q);
    }
  }

  #arms(dt, input, air, rs, k) {
    const r = this.r,
      P = this.p,
      inn = air ? this.armsIn : 0.25;
    this.arme.tick(dt, air);
    this.spreadT = 0;
    let bend = 0;
    for (let i = 0; i < 2; i++) {
      const sg = i ? 1 : -1,
        h = this.arme.haand(i, dt, air, _h); // lange, løse arme, der svinger med højre pind (arme.js)
      const pole = _pole.set(sg * 0.55, -0.35, 0.75);
      if (air && this.armTilt) h.add(_g1.set(0, 0, -this.armTilt * 0.4));
      if (air && this.reach[1 - i] > 0 && !(this.reach[i] > 0))
        h.lerp(
          this.grabP[1 - i]?.ak ? this.grabP[1 - i].free : _g1.set(sg * 0.62, lerp(0.42, 0.05, inn), 0.02),
          this.reach[1 - i] * 0.85,
        );
      const G = _g4;
      if (this.#grabs(dt, input, i, G)) {
        const s = this.reach[i];
        h.lerp(G, s);
        pole.copy(this.grabP[i].pole[i]);
        bend = Math.max(bend, s);
      }
      const l = h.distanceTo(r.sk.off.shoulder[i]),
        m = (r.sk.upper + r.sk.grip) * 0.985;
      if (l > m)
        h.sub(r.sk.off.shoulder[i])
          .multiplyScalar(m / l)
          .add(r.sk.off.shoulder[i]);
      this.handS[i].lerp(h, 1 - Math.exp(-(this.throwT < 0.35 ? 45 : this.reach[i] ? 26 : 32) * dt));
      P.hand[i].copy(this.handS[i]);
      P.pole[i].copy(pole);
    }
    this.spread = damp(this.spread, bend ? this.spreadT : 0, 7, dt);
    if (!bend) this.grabDist = 0.5;
  }

  #head(dt, air) {
    // blikket: mod fartretningen på jorden, mod landingen eller hen over skulderen i luften
    const r = this.r,
      q = r.quat(2, _q2).conjugate(),
      t = _g1.copy(this.travel);
    if (this.speed < 1.5) r.axis(2, 2, t).negate();
    if (air && this.pred && !this.pred.none)
      t.set(this.pred.x - r.com.x, this.pred.y - r.com.y, this.pred.z - r.com.z).normalize();
    if (air && Math.abs(this.wspin ?? 0) > 3) {
      r.axis(2, 2, t).negate();
      t.applyAxisAngle(r.axis(2, 1, _g2), Math.sign(this.wspin) * 0.9);
    }
    t.applyQuaternion(q);
    const yaw = clamp(Math.atan2(-t.x, -t.z), -1.25, 1.25),
      pit = clamp(Math.atan2(t.y, Math.hypot(t.x, t.z)), -0.5, 0.75);
    // I ro kigger han ned foran sig med hovedet lidt på skrå, og efter en landing kigger han væk til siden, som om det var ingenting.
    const LO = LOES[r.gear === 'board' ? 'board' : 'ski'],
      ro = air ? 0 : this.ro,
      b = air ? 0 : (this.bang ?? 0);
    _q2
      .setFromAxisAngle(AY, yaw + b * 0.55 * this.hv)
      .multiply(_q3.setFromAxisAngle(AX, pit - LO.blik * ro - 0.14 * b))
      .multiply(_q3.setFromAxisAngle(AZ, LO.tilt * this.hv * ro));
    this.p.head.slerp(_q2, 1 - Math.exp(-lerp(9, 3.5, ro) * dt));
  }

  /** Ønsket kropsakse og drejning. Selve momentet lægges på i assist() ved hvert fysikskridt. */
  #balance(dt, input, lean, brake) {
    const { r, n, f, right, tw } = this,
      sp = this.speed,
      g0 = tw.gravity,
      board = r.gear === 'board',
      a = this.aDes;
    this.aPrev.copy(a);
    // Så langt kan man læne sig: sneen skal kunne bære svinget. Under 5 m/s skrides der rundt, over det bestemmer skiens indsving.
    const kLim = lerp(0.17, 1.4 * r.sidecut, smooth(4, 8, sp)),
      deep = smooth(0.05, 0.2, Math.max(...r.skis.map((q) => q.powder ?? 0))), // pudder giver efter: dér lægger man sig mindre ned
      max = Math.min((board ? 54 : 47) * DEG, Math.atan((sp * sp * kLim) / g0) * 1.08 + 3 * DEG) * (1 - 0.4 * deep),
      phiC = Math.atan2(this.dc.dot(right), Math.max(0.2, this.dc.dot(n))),
      psi = clamp(Math.atan2(this.dc.dot(f), Math.max(0.2, this.dc.dot(n))), -1.0, 0.5);
    // Landede man lige, vil man også køre lige videre: uden input rettes et lille skævt ryk fra landingen op igen.
    // Det samme gælder, når man slipper pinden efter et sving. En flad ski søger desuden selv ned mod faldlinjen, når den næsten peger den vej.
    const hd = Math.atan2(this.travel.x, -this.travel.z),
      hands = this.onRail || this.throwing || this.crashed || Math.abs(lean) >= 0.12 || brake >= 0.2 || sp < 4;
    let keep = 0;
    if (!this.grounded || this.landT < 0.06) {
      this.head0 = this.hjaelp.egen?.hd ?? hd;
      this.freeT = 1;
    } else {
      this.freeT = hands ? 0 : (this.freeT ?? 0) + dt;
      if (this.freeT < 0.45) this.head0 = hd;
      else {
        if (this.linjeHd !== undefined) this.head0 = this.linjeHd;
        else if (!this.lip && Math.abs(this.head0) < 10 * DEG) this.head0 *= Math.exp(-0.6 * dt);
        const e = Math.atan2(Math.sin(this.head0 - hd), Math.cos(this.head0 - hd)),
          m = (this.landT < 2.6 && this.landAir > 0.6 ? 11 : 6) * DEG;
        keep = Math.abs(e) < 0.5 ? clamp(e * 1.6, -m, m) * smooth(0.15, 0.45, this.landT) : 0;
      }
    }
    const fri = 1 - this.butter.s; // i en butter styres der ikke med hældningen: kroppen skal stå lige over den trykkede ende
    let cmd =
      this.popQ > 0
        ? 0
        : fri * clamp(lean * max + (this.steerRail ?? 0) + keep, -max, max) * (1 - 0.25 * clamp(input.crouch, 0, 1)); // med samlede ben kan man ikke strække sig ud i svinget
    // Læn dig aldrig mere end 25 grader foran den kraft, sneen giver lige nu. Ellers er kroppen inde i svinget, før skiene drejer, og så vælter man indad.
    if (!board && this.grounded && !this.onRail) cmd = clamp(cmd, phiC - 25 * DEG, phiC + 25 * DEG);
    // Så hurtigt kan kroppen skifte fra den ene kant til den anden: ca. 80 grader i sekundet, blødt i begge ender.
    // Går det hurtigere, løftes tyngdepunktet i skiftet, skiene mister trykket, og kroppen ruller videre og vælter på den anden side.
    const rt = (board ? 1.5 : 1.4) * dt;
    this.phiR = (this.phiR ?? 0) + clamp(cmd - (this.phiR ?? 0), -rt, rt);
    this.phiCmd = damp(this.phiCmd ?? 0, this.phiR, 14, dt);
    // Kroppens faktiske hældning til siden. Svinget lægges efter den, som på en motorcykel, så kraften fra sneen altid går op gennem kroppen.
    const ax = _t2.copy(r.com).sub(r.feet).sub(this.supX).addScaledVector(this.skiN, 0.1),
      phB = (this.butter.uden(ax), Math.atan2(ax.dot(right), Math.max(0.2, ax.dot(n))));
    this.phiB = this.grounded ? damp(this.phiB ?? 0, clamp(phB, -1.1, 1.1), 30, dt) : phB;
    // Linjeholder: uden input kører man lige ud, også når kroppen står lidt skævt på brættet.
    const ty = this.travel;
    if (this.grounded && !this.onRail && !this.crashed && sp > 2.5 && this.tPrev) {
      const turn = _t.crossVectors(this.tPrev, ty).dot(n) / dt,
        want = (-g0 * n.y * Math.tan(this.phiCmd) + g0 * right.y) / Math.max(sp, 3.2); // tyngden trækker stille mod faldlinjen
      this.turnF = damp(this.turnF ?? 0, clamp(turn, -4, 4), 18, dt);
      if (this.landT > 0.4 && !this.throwing && brake < 0.2 && Math.abs(lean) < 0.15 && !(this.railSide?.w > 0.1))
        this.phiI = clamp((this.phiI ?? 0) + clamp((this.turnF - want) * (sp / g0), -0.5, 0.5) * 1.2 * dt, -0.1, 0.1);
      else this.phiI = damp(this.phiI ?? 0, 0, 2.5, dt);
    } else {
      this.turnF = 0;
      if (!this.grounded) this.phiI = damp(this.phiI ?? 0, 0, 3, dt);
    }
    (this.tPrev ??= V()).copy(ty);
    const line = this.phiCmd + (this.phiI ?? 0) * (this.throwing ? 0.5 : 1) * fri;
    let phi = lerp(line, phiC, brake > 0.3 ? 0.9 : this.throwing || this.lip?.k.kind === 'kicker' ? 0 : 0.12 * fri);
    if (this.onRail) phi = this.phiCmd * 0.25;
    this.phi = damp(this.phi ?? 0, phi, 16, dt);
    a.copy(n)
      .addScaledVector(right, Math.tan(clamp(this.phi, -1.15, 1.15)))
      // hockeystop: læn dig væk fra farten, før modstanden bygger op
      .addScaledVector(
        f,
        Math.tan(lerp(psi, -0.5, 0.75 * (this.brakeL ?? 0))) * (this.onRail ? 0 : 0.85) + this.butter.fore * 0.06,
      )
      .normalize();
    // Ved høj tyngde bærer sneen først svinget ved højere fart. Fra et mærke på tværs af bakken holder han sig derfor i lod lidt længere, ellers vælter han indad.
    const lav = this.glider === undefined ? 3 : 3 * Math.max(1, (g0 / 9.81) ** 2);
    if (sp > lav || brake > 0.2) this.glider = undefined;
    if (sp < lav) {
      // I gang fra stilstand: lodret i starten og derefter langs kraften fra sneen. Til siden bruges altid lod, ellers jagter kroppen sin egen slinger.
      // Starter han fra sit mærke med skiene ned ad bakken (`glider`), er han på vej med det samme. Så står han vinkelret på sneen fra begyndelsen og nikker ikke forover.
      _t.copy(f)
        .multiplyScalar(this.dc.dot(f))
        .addScaledVector(n, this.dc.dot(n))
        .addScaledVector(right, UP.dot(right))
        .normalize();
      a.lerp(_t.lerp(UP, smooth(1.6, 0.8, sp) * (1 - (this.glider ?? 0))), 1 - smooth(0.6, lav, sp)).normalize();
    }
    if (!this.grounded || !this.lip) {
      this.trimU = this.trimV = undefined;
    }
    this.wTrim.set(0, 0, 0);
    this.trimW = 0;
    this.trimOn = false;
    const lip = this.lip;
    if (
      this.popT > 0 &&
      lip?.k.kind !== 'kicker' &&
      this.grounded &&
      (!this.onRail || this.hjaelp.hop) &&
      !this.throwing
    ) {
      // Hop uden en kant foran: tag ingen rotation med op.
      (this.trimL ??= V()).set(0, 0, 0);
      this.trimOn = true;
      this.trimW = smooth(0.1, 0.5, this.popAge / this.popDur);
    }
    this.spinTrim = 0;
    if (lip?.pred && lip.t < 0.44 && !lip.pred.none && lip.k.kind === 'kicker') {
      const p = lip.pred,
        nl = _t.set(p.nx, p.ny, p.nz),
        flip = Math.abs(this.throwing ? this.throwDir.y : this.wind.y),
        spin = Math.abs(this.throwing ? this.throwDir.x : this.wind.x),
        isF = flip > 0.4 && flip >= spin * 0.6,
        isS = !isF && spin > 0.3;
      const cork = isF && spin > 0.25;
      const a0 = _t2
          .copy(n)
          .lerp(UP, isF ? 0.15 : 0.34)
          .normalize(),
        wgt = isS ? smooth(0.42, 0.18, lip.t) : smooth(0.34, 0.12, lip.t);
      a.lerp(a0, wgt).normalize();
      this.spinTrim = isS || cork ? wgt : 0;
      if (cork) {
        // Cork: aksen kredser om impulsmomentet på en kegle. Lad keglen gå gennem både afsættets og landingens normal: L·a0 = L·nl.
        const e1 = _g1.copy(nl).addScaledVector(a0, -nl.dot(a0)),
          sd = e1.length(),
          I = r.I;
        if (sd > 1e-3)
          this.wTrim
            .copy(e1)
            .multiplyScalar(
              ((r.L.dot(this.a) / sd) * Math.tan(Math.atan2(sd, nl.dot(a0)) / 2)) / ((I[0] + I[4] + I[8]) * 0.4),
            );
        this.trimW = wgt;
      } else if (!isF) {
        this.#topTrim(this.butter.akse(a0), nl, Math.max(0.5, p.t + lip.t * 0), isS ? r.L.dot(this.a) : 0); // i en butter sætter han af, mens han læner sig ud over enden
        this.trimW = wgt;
      }
    }
    this.butter.akse(a);
    // hvor hurtigt aksen skal følge terrænet (og anklerne: flyt trykket langs skien for at styre rotationen forover/bagover)
    _t.crossVectors(this.aPrev, a).divideScalar(dt);
    const l = _t.length();
    if (l > 4) _t.multiplyScalar(4 / l);
    this.wDes.lerp(_t, 1 - Math.exp(-25 * dt));
    if (this.trimW > 0) this.wDes.lerp(this.wTrim, this.trimW);
    // styring: koordineret sving + ret skiene ind efter farten
    const h = _t.copy(this.skiF).addScaledVector(n, -this.skiF.dot(n)).normalize();
    let beta = Math.atan2(_t2.crossVectors(h, f).dot(n), h.dot(f));
    if (Math.abs(beta) > Math.PI / 2) beta -= Math.sign(beta) * Math.PI;
    this.beta = beta;
    // Den drejning, der passer til hældningen. Læner kroppen mindre end pinden beder om, svinges der lidt mindre, så den falder ind i svinget.
    const phX = clamp(this.phiB + 0.25 * (this.phiB - line), -1.0, 1.0),
      mix = smooth(3, 7, sp) * (this.throwing || this.lip?.k.kind === 'kicker' ? 0 : 1);
    let yr =
      ((-g0 * n.y * Math.tan(lerp(this.phiCmd, phX, mix)) + g0 * right.y * mix) / Math.max(sp, 3.2)) * tw.steer -
      lean * 1.6 * (1 - smooth(1, 6, sp));
    // Hvor meget af skiens indsving der bides i: skien skærer netop den bue, der køres. Er buen skarpere end skien kan, skrider den.
    const kw =
      this.grounded && !this.onRail && Math.sign(-yr) === Math.sign(this.phiB) ? Math.abs(yr) / Math.max(sp, 3) : 0;
    r.kWant = damp(r.kWant, kw, 25, dt);
    const fresh = this.grounded && !this.onRail ? smooth(0.8, 0.4, Math.min(this.landT, this.railT)) : 0;
    if (sp > 1.5) yr += clamp(beta, -1.2, 1.2) * lerp(4.5, 9, fresh);
    this.pivot = 0;
    if (this.grounded && !this.onRail && sp < 6 && brake < 0.2 && !this.crashed) {
      // Ved lav fart vælger pinden en skrå retning ned ad bakken, og uden pind peger skiene lige ned. Jo fladere bakke, jo mindre skråt:
      // tyngden langs skien skal være flere gange større end gnidningen.
      // Så kommer man altid i gang igen, også med svingtasten holdt nede. Ellers ville man dreje rundt på stedet.
      const st = Math.sqrt(Math.max(0, 1 - n.y * n.y)),
        low = smooth(6, 2, sp) * smooth(0.02, 0.09, st),
        skrå = Math.min(35 * DEG, Math.acos(Math.min(0.97, (tw.glide * 3) / Math.max(0.01, st)))),
        dn = _t3.set(n.x * n.y, n.y * n.y - 1, n.z * n.y).normalize();
      let e = Math.atan2(_t2.crossVectors(h, dn).dot(n) * this.sw, h.dot(dn) * this.sw) - clamp(lean, -1, 1) * skrå;
      e = Math.atan2(Math.sin(e), Math.cos(e));
      this.pivot = low * Math.min(1, Math.abs(e) * 2);
      yr = lerp(yr, clamp(e * 4, -2, 2), low);
    }
    if (this.steerRail) yr -= Math.tan(this.steerRail) * (g0 / Math.max(3, sp)) * 1.5;
    // Lander man skævt (efter et spin eller et rail), skrider skiene på den øverste kant, til de er rettet ind. Ellers bider den nederste kant, og man vælter.
    const skid = fresh * smooth(board ? 0.22 : 0.07, board ? 0.75 : 0.45, Math.abs(beta)) * 0.75,
      bkT =
        brake > 0.2 && (this.grounded || this.airT < 0.3) && !this.onRail
          ? brake * smooth(0.5, 1.1, Math.abs(beta))
          : 0;
    this.brakeL = damp(this.brakeL ?? 0, Math.max(bkT, skid), skid > bkT ? 45 : 10, dt);
    if (brake > 0.2) {
      const side = Math.abs(lean) > 0.2 ? Math.sign(lean) : this.brakeSide;
      this.brakeSide = side;
      const want = -side * 1.35 * brake;
      let e = want + beta; // et bræt er lige godt begge veje: vælg den nærmeste tværstilling
      e -= Math.round(e / Math.PI) * Math.PI;
      yr = clamp(e * 6, -6, 6);
    }
    if (this.onRail && this.rail) yr = this.hjaelp.drej(dt, input);
    else if (!this.onRail) this.railAng = 9;
    if (!this.onRail) yr = this.butter.yaw(yr, dt);
    if (this.lige)
      yr = lerp(
        yr,
        clamp(-wrapPi(this.lige.hd - Math.atan2(this.skiF.x, -this.skiF.z)) * LIGE.g, -LIGE.w, LIGE.w),
        this.lige.w * (1 - this.butter.s),
      );
    this.yawRate = damp(this.yawRate, yr, 14, dt);
    // Anklerne flytter trykpunktet langs skien. Ægte moment gennem støvlen, også når hjælpen er slået fra.
    if (!board) {
      let t = 0;
      if (this.grounded && !this.onRail) {
        const lat = right,
          ax = _t.copy(r.com).sub(r.feet).addScaledVector(this.skiN, 0.1).normalize(),
          e = _t2.crossVectors(ax, a).dot(lat),
          dw = this.wDes.dot(lat) - r.wb.dot(lat),
          thr = this.throwing ? this.throwDir.y : 0;
        t =
          Math.abs(thr) > 0.3
            ? thr * 0.17 * smooth(0.2, 0.6, this.throwT / this.thrDur)
            : clamp(-(e * (1 - this.trimW * 0.6) * 0.75 + dw * (0.16 + 0.16 * this.trimW)), -0.24, 0.24);
      }
      this.ankleCmd = damp(this.ankleCmd ?? 0, this.butter.balance(a, this.wDes, t * df0(this)), 40, dt);
    } else this.ankleCmd = 0;
  }

  /**
   * Akse-trim i afsættet. I luften er kroppen en fri snurretop: aksen a kredser om impulsmomentet, da/dt = L x a / I.
   * Find det tværgående impulsmoment, der bringer aksen fra a til landingens normal på T sekunder, når spinnet er Ls.
   */
  #topTrim(a, nl, T, Ls) {
    const I = this.r.I,
      Ia =
        a.x * (I[0] * a.x + I[1] * a.y + I[2] * a.z) +
        a.y * (I[1] * a.x + I[4] * a.y + I[5] * a.z) +
        a.z * (I[2] * a.x + I[5] * a.y + I[8] * a.z),
      I0 = Math.max(5, (I[0] + I[4] + I[8] - Ia) / 2), // kroppens inerti på tværs lige nu, strakt i afsættet
      // og i svævet: et lige hop samler benene (og måske et grab), så dér tæller en meget mindre inerti
      sk = this.r.sk,
      It =
        Math.abs(Ls) > 4 ? I0 * 0.92 : Math.min(I0 * 0.8, 7.6 * (sk.mass.reduce((a, b) => a + b) / 75) * sk.k * sk.k),
      Iw = Math.abs(Ls) > 4 ? It : I0,
      k = T / It;
    const e1 = _g1.copy(nl).addScaledVector(a, -nl.dot(a)),
      sd = e1.length();
    if (sd < 1e-3) {
      this.wTrim.set(0, 0, 0);
      return;
    }
    e1.divideScalar(sd);
    const e2 = _g2.crossVectors(a, e1),
      del = Math.atan2(sd, nl.dot(a));
    const end = (u, v) => {
      _g3.copy(a).multiplyScalar(Ls).addScaledVector(e1, u).addScaledVector(e2, v);
      const l = _g3.length();
      if (l < 1e-6) return _g4.copy(a);
      return _g4.copy(a).applyAxisAngle(_g3.divideScalar(l), l * k);
    };
    let u = this.trimU ?? 0,
      v = this.trimV ?? del / k;
    for (let it = 0; it < 4; it++) {
      let q = end(u, v);
      const x = q.dot(e1) - sd,
        y = q.dot(e2),
        h = 0.05;
      q = end(u + h, v);
      const xu = (q.dot(e1) - sd - x) / h,
        yu = (q.dot(e2) - y) / h;
      q = end(u, v + h);
      const xv = (q.dot(e1) - sd - x) / h,
        yv = (q.dot(e2) - y) / h;
      // dæmpet mindste kvadrater, så løsningen ikke løber løbsk nær en hel omgang
      const lm = 2e-4,
        A = xu * xu + yu * yu + lm,
        B = xu * xv + yu * yv,
        D = xv * xv + yv * yv + lm,
        gu = xu * x + yu * y + lm * u * 0.2,
        gv = xv * x + yv * y + lm * v * 0.2,
        det = A * D - B * B;
      if (Math.abs(det) < 1e-12) break;
      u -= clamp((D * gu - B * gv) / det, -4, 4);
      v -= clamp((A * gv - B * gu) / det, -4, 4);
      const m = Math.hypot(u, v);
      if (m > 11) {
        u *= 11 / m;
        v *= 11 / m;
      }
    }
    this.trimU = u;
    this.trimV = v;
    (this.trimL ??= V()).copy(e1).multiplyScalar(u).addScaledVector(e2, v); // impulsmomentet på tværs af kroppen, som det skal være i det øjeblik, skiene slipper
    this.trimOn = true;
    this.wTrim
      .copy(e1)
      .multiplyScalar(u / Iw)
      .addScaledVector(e2, v / Iw);
  }

  /** Balancehjælp: en drejning af hele kroppen, begrænset af belastningen under skiene. 0 i luften. */
  assist(dt) {
    const { r, tw, alpha, acc } = this;
    alpha.set(0, 0, 0);
    this.stepDt = dt;
    const v = r.vcom,
      sp = v.length(),
      rho = (0.5 * 1.1 * lerp(0.57, 0.47, clamp(this.crouch, 0, 1)) * tw.airDrag) / r.totalNow;
    acc.copy(v).multiplyScalar(-rho * sp);
    this.assistNm = 0;
    const lf = clamp((r.Fn / (r.totalNow * tw.gravity) - 0.05) / 0.4, 0, 1);
    this.gF = lf > (this.gF ?? 0) ? lf : damp(this.gF ?? 0, lf, 60, dt);
    if (this.airPush && lf === 0 && !this.crashed) {
      r.axis(2, 1, _t).multiplyScalar(this.airPush.yaw);
      alpha.add(_t).addScaledVector(this.right, -this.airPush.pitch);
    }
    if (this.grounded) this.glap = false;
    if (this.grounded) this.kastet = this.throwing || this.throwT < 0.45; // tager han et kast med fra kanten?
    if (lf === 0 && !this.crashed && this.airT > 0.05) {
      // Luftmodstand som ror: arme og krop dæmper slinger på tværs af rotationen, som hos en faldskærmsudspringer. Loftet er en vægtstang gange vindkraften, så det kan aldrig skabe rotation.
      const Lm = r.L.length(),
        cap = 0.08 * rho * r.totalNow * sp * sp * Math.min(1, tw.reflex * 1.25) * this.folden.vind;
      if (
        !this.flipping &&
        (this.kastet || Math.abs(this.wspin ?? 0) > 1.2) &&
        this.lineB &&
        this.pred &&
        !this.pred.none
      ) {
        // Spin og halve kast: kroppen skal stå på landingen, når den rammer. Han ved, hvor skævt han står og hvor lang tid der er, og læner sig i vinden, så han vipper derhen i ét roligt træk.
        // Kun det skæve rettes. Drejningen om kroppens egen akse er præcis den, afsættet gav.
        // Det er kroppens egen hovedakse, der rettes op: den lette akse, den kan rotere støt om. Foldet om skien ligger den et andet sted end linjen fra fødder til bryst.
        const bx = (this.lineP ??= V().copy(this.lineB));
        if (bx.dot(this.lineB) < 0.4) bx.copy(this.lineB);
        else for (let q = 0; q < 2; q++) bx.copy(solve3(r.I, bx, _t6)).normalize();
        // En krop, der spinner, er en snurretop, og dens bane kan regnes ud på forhånd. Derfor: hvor skævt vil han stå i landingen, hvis han ingenting gør?
        // Ret så netop det, med mindst mulig kraft fordelt over resten af svævet. Er spinnet allerede rent, er kraften nul.
        const nl = this.lineT,
          I = r.I,
          T = _t6.set(0, 0, 0),
          e1 = _t5.set(1, 0, 0).addScaledVector(nl, -nl.x).normalize(),
          e2 = _g1.crossVectors(nl, e1),
          s = Math.hypot(bx.dot(e1), bx.dot(e2)),
          k = s > 1e-4 ? Math.atan2(s, bx.dot(nl)) / s : 1,
          pr = bx.dot(e1) * k,
          pi = bx.dot(e2) * k,
          Is =
            bx.x * (I[0] * bx.x + I[1] * bx.y + I[2] * bx.z) +
            bx.y * (I[3] * bx.x + I[4] * bx.y + I[5] * bx.z) +
            bx.z * (I[6] * bx.x + I[7] * bx.y + I[8] * bx.z),
          I1 = (I[0] + I[4] + I[8] - Is) / 2,
          Lz = r.L.dot(nl),
          hold = this.reach[0] > 0 || this.reach[1] > 0 ? 0.42 * 0.9 : 0, // i et greb: så lang tid før landingen åbner han kroppen igen, og så drejer aksen langsommere
          If = Math.max(I1, 10 * r.inertiK),
          t = Math.max(0.24, this.pred.t - 0.06),
          lr = r.L.dot(e1),
          li = r.L.dot(e2);
        // A: hvor meget aksen når at kredse på tiden q. B: hvor meget et skub i impulsmomentet når at flytte aksen (som komplekse tal i planet på tværs af landingens normal).
        const bane = (q, o) => {
          const seg = (d, J, w) => {
            const O = Math.abs(Lz / J) < 0.02 ? 0.02 : Lz / J,
              x = Math.cos(O * d),
              y = Math.sin(O * d);
            w[0] = x;
            w[1] = y;
            w[2] = (1 - x) / (J * O);
            w[3] = -y / (J * O);
          };
          seg(Math.max(0, q - hold), I1, _s1);
          seg(Math.min(q, hold), If, _sB);
          const [ar, ai, br, bi] = _s1,
            [cr, ci, dr, di] = _sB;
          o[0] = cr * ar - ci * ai;
          o[1] = cr * ai + ci * ar;
          o[2] = cr * br - ci * bi + dr;
          o[3] = cr * bi + ci * br + di;
          return o;
        };
        let W = 1e-6;
        for (let q = 0; q < 6; q++) {
          bane(((q + 0.5) / 6) * t, _sO);
          W += ((_sO[2] * _sO[2] + _sO[3] * _sO[3]) * t) / 6;
        }
        const [Ar, Ai, hr, hi] = bane(t, _sO),
          fr = Ar * pr - Ai * pi + hr * lr - hi * li, // skævheden i landingen, hvis han ingenting gør
          fi = Ai * pr + Ar * pi + hr * li + hi * lr;
        this.miss = Math.hypot(fr, fi);
        T.addScaledVector(e1, -(hr * fr + hi * fi) / W).addScaledVector(e2, -(hr * fi - hi * fr) / W);
        T.addScaledVector(bx, -T.dot(bx));
        if (T.length() > cap * 2) T.setLength(cap * 2);
        alpha.add(solve3(r.Iu, T, _t5));
      } else if (Lm > 3) {
        const T = _t5
          .copy(r.wb)
          .addScaledVector(r.L, -r.wb.dot(r.L) / (Lm * Lm))
          .multiplyScalar(-12);
        if (T.length() > cap) T.setLength(cap);
        alpha.add(solve3(r.Iu, T, _t6));
      }
    }
    if (lf > 0 && !this.crashed) this.hjaelp.skub(dt, acc, lf);
    if (!this.crashed && lf > 0) {
      const a = this.a.copy(r.com).sub(r.feet).sub(this.supX).addScaledVector(this.skiN, 0.1).normalize(),
        d = this.aDes,
        w = r.wb,
        e = _t.crossVectors(a, d),
        c = a.dot(d);
      if (c < 0) e.normalize();
      const land = this.landT < 0.5 ? 1.25 : 1;
      const st = this.throwing ? (this.spinTrim ?? 0) : 0,
        kp = lerp(95 * (1 - this.trimW * 0.6), 50, st) * land,
        kd = lerp(17 * (1 + 2 * this.trimW), 40, st) * land,
        want = _t2.copy(this.wDes).addScaledVector(a, -this.wDes.dot(a)),
        wp = _t3.copy(w).addScaledVector(a, -w.dot(a)),
        t = _t4.copy(e).multiplyScalar(kp).addScaledVector(want.sub(wp), kd);
      // I et spin-kast skal rotationen ligge om kroppens egen akse: snekraftens moment på tværs af aksen udlignes, som når man lægger trykket det rigtige sted under foden.
      const ln = this.landAir > 0.3 ? smooth(0.5, 0.2, this.landT) : 0,
        cw = Math.max(st, ln * 0.85, this.trimW * 0.7),
        cap = lerp(420, 700, ln);
      this.Mf.lerp(r.Mc, 1 - Math.exp(-(220 + 300 * ln) * dt));
      if (cw > 0) {
        const T = _t5.copy(this.Mf).multiplyScalar(-cw * Math.min(1, tw.balance));
        T.addScaledVector(a, -T.dot(a));
        if (T.length() > cap) T.setLength(cap);
        solve3(r.Iu, T, _t6);
        t.add(_t6);
      }
      // uden spin-kast skal kroppen heller ikke tage en drejning med fra kanten
      if (this.trimW > 0 && !(this.throwing && Math.abs(this.throwDir.x) > 0.25))
        t.addScaledVector(a, clamp(-w.dot(a) * 22, -40, 40) * this.trimW);
      // under et flip-kast slipper hjælpen tværaksen fri: rotationen skal komme fra kroppen
      const thr = this.throwing ? smooth(0.6, 0.5, this.throwT) : 0,
        fy = thr * Math.abs(this.throwDir.y);
      if (fy > 0) {
        const lat = this.right,
          k = t.dot(lat);
        t.addScaledVector(lat, -k * smooth(0.2, 0.6, fy));
      }
      const mx = (48 + 40 * Math.max(st, ln * 1.4)) * tw.balance * land,
        l = t.length();
      if (l > mx) t.multiplyScalar(mx / l);
      alpha.addScaledVector(t, lf * Math.min(1, tw.balance * 4));
      this.butter.maerk(alpha, dt);
      if (fy > 0.2) {
        // Flip: rytteren presser på haler (backflip) eller snuder (frontflip). Skien er en lang vægtstang, så momentet kan højst være
        // trykket under skiene gange 0,42 m. Slipper sneen, stopper det. Kastets størrelse bestemmer, hvor meget rotation han går efter.
        const lat = this.right,
          prog = smooth(0, 0.9, this.throwT / this.thrDur),
          goal = -this.throwAmp.y * 40 * tw.throwPower * prog,
          lever = 0.42 * r.Fn,
          miss = goal - r.L.dot(lat),
          Tq =
            clamp(miss * (miss * goal > 0 ? 24 : 24), -lever, lever) *
            smooth(0.2, 0.6, fy) *
            Math.min(1, tw.balance * 2);
        this.flipNm = Tq;
        _t5.copy(lat).multiplyScalar(Tq);
        if (Math.abs(this.throwDir.x) < 0.25) {
          // Rent flip: alt andet end tværaksen skal ud af rotationen, før skiene slipper. Rytteren drejer fra med kanterne (højst 0,3 m gange trykket)
          // og flytter trykket på tværs under fødderne (højst en halv fodbredde på bræt, en halv skiafstand på ski).
          const pr = _t6.copy(r.L).addScaledVector(lat, -r.L.dot(lat)),
            yw = pr.dot(this.n),
            K = 20 * thr;
          pr.addScaledVector(this.n, -yw);
          const rl = pr.length(),
            mr = (r.skis.length > 1 ? 0.16 : 0.12) * r.Fn,
            my = 0.3 * r.Fn;
          _t5.addScaledVector(this.n, clamp(-yw * K, -my, my));
          if (rl > 1e-4) _t5.addScaledVector(pr, -Math.min(K, mr / rl));
        }
        alpha.add(solve3(r.Iu, _t5, _t6));
      }
      if (this.trimOn && this.trimW > 0.3) {
        // Sidste stykke før kanten: tag præcis den rotation med, der passer til landingen. Trykket kan flyttes højst 0,35 m langs skiene.
        const m = _t5
            .copy(this.trimL)
            .sub(r.L)
            .addScaledVector(a, r.L.dot(a) - this.trimL.dot(a))
            .multiplyScalar(60 * smooth(0.3, 0.9, this.trimW) * Math.min(1, tw.balance * 2)),
          cap = 0.35 * r.Fn;
        if (m.length() > cap) m.setLength(cap);
        alpha.add(solve3(r.Iu, m, _t6));
      }
      const fx = thr * Math.abs(this.throwDir.x);
      if (fx > 0.25) {
        // Spin: mangler kastet skrue, skubber benene ekstra fra mod kanterne. Loftet er kantgrebet: 0,3 m gange trykket under skiene.
        const prog = smooth(0, 0.95, this.throwT / this.thrDur),
          arm = this.butter.arm,
          goal = -this.throwAmp.x * 26 * tw.throwPower * prog,
          miss = goal - r.L.dot(a),
          U = r.Iu,
          Ia =
            a.x * (U[0] * a.x + U[1] * a.y + U[2] * a.z) +
            a.y * (U[1] * a.x + U[4] * a.y + U[5] * a.z) +
            a.z * (U[2] * a.x + U[5] * a.y + U[8] * a.z);
        // Sneen bremser drejningen, indtil skiene slipper. Det, der bliver ved med at mangle, lægges oveni, så spinnet passer, når kanten kommer.
        this.missI =
          this.throwT < 0.02
            ? 0
            : clamp((this.missI ?? 0) + miss * dt * (Math.abs(this.throwDir.y) < 0.3 ? 1 : 0), -1.2, 1.2);
        if (miss * goal > 0)
          alpha.addScaledVector(
            a,
            (clamp(miss * 30 + this.missI * 300, -arm * r.Fn, arm * r.Fn) *
              smooth(0.25, 0.6, fx) *
              Math.min(1, tw.balance * 2)) /
              Math.max(0.5, Ia),
          );
      }
      this.assistNm = alpha.length() * 6;
      const wound = this.windUp ?? 0,
        grip = this.throwing
          ? 1 + 1.1 * Math.abs(this.throwDir.x)
          : wound > 0.1
            ? 1 + 1.1 * wound
            : this.landAir > 0.3 && this.landT < 0.5
              ? lerp(1.9, 1, smooth(0.3, 0.5, this.landT))
              : this.butter.greb,
        N = r.skis.length;
      this.yawNm = 0; // i kastet sætter rytteren kanterne: skiene bliver, kroppen drejer
      for (const s of r.skis) {
        if (s.released) continue;
        const ws = r.ang[s.mid * 3] * this.n.x + r.ang[s.mid * 3 + 1] * this.n.y + r.ang[s.mid * 3 + 2] * this.n.z,
          mx = (this.onRail ? 130 : 100) * tw.steer * grip * (3 - N),
          T = clamp((this.yawRate - ws) * 90 * (1 + 6 * (grip - 1)) * (3 - N), -mx, mx) * lf;
        r.phys.v.Set(this.n.x * T, this.n.y * T, this.n.z * T);
        r.bodies[s.mid].AddTorque(r.phys.v);
        this.yawNm += T;
      }
      this.#edges(lf);
    }
    if (!this.crashed)
      for (let i = 0; i < 2; i++) {
        // hånden på vej ud: arm og ben trækker hånd og ski mod hinanden, dæmpet, så de mødes blødt
        const q = this.pullT[i];
        if (!q || r.grab[i] || !(this.reach[i] > 0)) continue;
        const l = r.hand(i, _g1).distanceTo(r.skiPoint(q.si, q.along, q.side, _g2)),
          vc = q.l === undefined ? 0 : (q.l - l) / dt;
        q.l = l;
        r.pull(i, q.si, q.along, q.side, clamp(600 * l - 40 * vc, 0, 240 * tw.muscle) * this.reach[i]);
      }
    if (!this.crashed) {
      this.#parallel();
      this.#torso(lf);
    }
    if (this.onRail && this.rail && !this.crashed) this.hjaelp.laas();
    r.field(alpha, acc, dt, Math.min(1, this.ro * 3)); // i den løse stilling arbejder hjælpen hele tiden lidt. Den må dreje ham, men ikke bremse ham
  }

  /** Hofterne retter bækkenet op i forhold til verden: et indre momentpar mellem bækken og lår (summen er nul). */
  #torso(lf) {
    const r = this.r,
      g = lf * Math.min(1, this.tw.muscle) * (this.onRail ? 0.7 : 1);
    if (g <= 0) return;
    const e = rotVec(_q.copy(this.qT).multiply(r.quat(0, _q2).conjugate()), _t),
      up = r.axis(0, 1, _t2),
      A = r.ang;
    e.addScaledVector(up, -0.8 * e.dot(up));
    const T = _t3.set(A[0], A[1], A[2]).sub(this.wDes);
    T.addScaledVector(up, -0.9 * T.dot(up))
      .multiplyScalar(-55)
      .addScaledVector(e, 1000)
      .multiplyScalar(g);
    const l = T.length(),
      mx = 320 * this.tw.muscle;
    if (l > mx) T.multiplyScalar(mx / l);
    this.torsoNm = T.length();
    r.couple(0, 8, T.x / 2, T.y / 2, T.z / 2);
    r.couple(0, 11, T.x / 2, T.y / 2, T.z / 2);
  }

  /** Fødder og ankler holder skiens kantvinkel på det, rytteren læner til. Kræver belastet sne. */
  #edges(lf) {
    const { r, tw } = this,
      N = r.skis.length,
      pb = this.throwing || this.lip?.k.kind === 'kicker' ? this.phi : lerp(this.phi, this.phiB, 0.6),
      flat = this.grounded && this.landAir > 0.3 ? (N > 1 ? smooth(0.32, 0.12, this.landT) : 0) : 0, // lige efter landingen ligger skiene fladt, så de ikke hugger en kant
      ph = clamp(pb * 1.12, -1.15, 1.15) * (1 - flat) * (1 - 0.85 * (this.pivot ?? 0)), // flade ski, mens de drejes i stilstand
      bk = this.brakeL ?? 0,
      up = _t
        .copy(this.n)
        .addScaledVector(this.right, Math.tan(ph) * (1 - 0.7 * bk))
        .addScaledVector(this.f, -0.62 * bk)
        .normalize(),
      mx = (N > 1 ? 95 : 170) * tw.steer * lf * (1 + bk), // i en opbremsning støtter benet mod støvlens skaft
      k = (N > 1 ? 420 : 760) * (1 + 0.6 * bk),
      d = (N > 1 ? 9 : 16) * (1 + 0.6 * bk);
    if (this.onRail) return;
    for (const s of r.skis) {
      if (s.released) continue;
      const f = r.skiDir(s.i, _t2),
        e = _t3.crossVectors(r.skiUp(s.i, _t4), up).dot(f),
        a = s.mid * 3,
        w = r.ang[a] * f.x + r.ang[a + 1] * f.y + r.ang[a + 2] * f.z,
        T = clamp(e * k - w * d, -mx, mx);
      r.phys.v.Set(f.x * T, f.y * T, f.z * T);
      r.bodies[s.mid].AddTorque(r.phys.v);
    }
  }

  /** Benene holder skiene i den planlagte stilling i forhold til hinanden (normalt parallelle): et indre momentpar, summen er nul. */
  #parallel() {
    const r = this.r;
    if (r.skis.length < 2 || r.skis[0].released || r.skis[1].released) return;
    const a = r.skis[0].mid,
      b = r.skis[1].mid,
      f = this.p.foot,
      wa = r.ang;
    // ønsket: ski 1 set fra ski 0, som fødderne står i stillingen
    _q.copy(f[0].q).conjugate().multiply(f[1].q);
    _q2.copy(r.quat(a, _q3)).multiply(_q).multiply(r.quat(b, _q3).conjugate());
    if (_q2.w < 0) _q2.set(-_q2.x, -_q2.y, -_q2.z, -_q2.w);
    const e = rotVec(_q2, _t5),
      d = r.skiDir(0, _t);
    e.addScaledVector(d, -0.65 * e.dot(d));
    const st = 1 + this.butter.s, // på snuden er der ingen hale på sneen til at holde skiene lige: benene må holde dem samlet
      k = 330 * st,
      q = 6 * st,
      mx = 140 * st,
      tx = e.x * k + (wa[a * 3] - wa[b * 3]) * q,
      ty = e.y * k + (wa[a * 3 + 1] - wa[b * 3 + 1]) * q,
      tz = e.z * k + (wa[a * 3 + 2] - wa[b * 3 + 2]) * q,
      l = Math.hypot(tx, ty, tz),
      m = l > mx ? mx / l : 1;
    r.couple(b, a, tx * m, ty * m, tz * m);
  }

  #crashCheck(dt) {
    const { r, terrain } = this;
    if (this.crashed) return;
    const tol = this.tw.crashTol,
      vn = -r.vcom.dot(this.n);
    const a = _t.copy(r.com).sub(r.feet).sub(this.supX).addScaledVector(this.skiN, 0.1).normalize(),
      err = Math.acos(clamp(a.dot(this.aDes), -1, 1));
    this.err = err;
    if (this.grounded && err > 1.12 * tol) this.errT += dt;
    else this.errT = Math.max(0, this.errT - 2 * dt);
    let hit = 0;
    const p = r.pos;
    for (const [i, rad] of [
      [3, 0.12],
      [2, 0.13],
      [0, 0.11],
    ]) {
      const h = p[i * 3 + 1] - terrain.height(p[i * 3], p[i * 3 + 2]) - rad * r.sk.fat;
      if (h < 0.03) hit = Math.max(hit, i === 3 ? 3 : i === 2 ? 2 : 1);
    }
    if (hit === 1) this.buttT = (this.buttT ?? 0) + dt;
    else this.buttT = 0;
    const sp = this.speed;
    if (
      (hit >= 2 && (sp > 2.5 || this.airT > 0)) ||
      this.errT > 0.1 / Math.max(0.5, 1) ||
      (hit === 1 && (this.buttT > 0.45 * tol || vn > 7 * tol))
    )
      this.crash(hit >= 2 ? 'krop' : hit ? 'numse' : 'balance');
  }
  crash(why) {
    if (this.crashed) return;
    this.crashed = true;
    this.crashT = 0;
    this.why = why;
    for (let i = 0; i < 2; i++) this.r.letGo(i);
    this.event?.('crash', { why, fart: this.speed });
  }
}

/**
 * Den løse stilling, når han bare kører. Målt op efter et foto af en rigtig freestyle-skiløber: hofterne ind under sig og rund ryg op til nakken, vægten på det ene ben,
 * og den frie fod lidt foran. Armene hænger, se arme.js. Vinkler i grader og mål i meter.
 * pel/spi = bækken og ryg fremad, rul/mod = bækkenet skråt og skuldrene den anden vej, yaw = hoften følger den forreste fod, fod = halv afstand mellem fødderne på langs,
 * side/bag = vægten til siden og bagud, ned = strakte ben, blik/tilt = hovedet nedad og på skrå.
 */
const SVR = 0.5,
  SVY = 0.28;
const LOES = {
  ski: {
    pel: -9,
    spi: 33,
    rul: 3,
    mod: 14,
    yaw: 9,
    fod: 0.085,
    side: -0.02,
    bag: 0.0,
    ned: 0.03,
    blik: 0.28,
    tilt: 0.09,
  },
  board: { pel: -2, spi: 27, rul: 3, mod: 9, yaw: 0, fod: 0, side: 0, bag: 0, ned: 0.07, blik: 0.12, tilt: 0.05 },
};
/** Kroppens inerti om dens længde i svævet for armene helt ude, ..., helt inde (tests/sim/armkal.mjs). Tabellen vendt om giver armene for en ønsket inerti. */
const ARME = { ski: [3.76, 3.55, 3.36, 3.24, 2.97], board: [3.03, 2.87, 2.7, 2.58, 2.5] };
const armFor = (board, I) => {
  const A = ARME[board ? 'board' : 'ski'];
  if (I >= A[0]) return 0;
  for (let i = 1; i < A.length; i++) if (I >= A[i]) return (i - (I - A[i]) / (A[i - 1] - A[i])) / (A.length - 1);
  return 1;
};
const _s1 = [0, 0, 0, 0],
  _sB = [0, 0, 0, 0],
  _sO = [0, 0, 0, 0];
const _m = new Matrix4(),
  _s = {},
  _s2 = {},
  _n = V(),
  _t = V(),
  _t2 = V(),
  _t3 = V(),
  _t4 = V(),
  _t5 = V(),
  _t6 = V(),
  _ax = V(),
  _h = V(),
  _pole = V(),
  _g1 = V(),
  _g2 = V(),
  _g3 = V(),
  _g4 = V(),
  _q = new Quaternion(),
  _q2 = new Quaternion(),
  _q3 = new Quaternion();
/** +1 når rytteren kører med næsen frem, -1 i switch: anklerne skal så virke modsat. */
const df0 = (c) => (Math.abs(c.dF.f) > 0.3 ? Math.sign(c.dF.f) : 1);
export { qAxis, rotVec };
