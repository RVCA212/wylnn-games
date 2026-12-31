import { Vector3 } from 'three';
import { DEG, clamp, damp, smooth, wrapPi } from './math.js';
import { ballistic } from './terrain.js';

const K = {
  sideM: 0.45, // så langt ved siden af midten kan man højst være og stadig sigte efter railet, m
  vink: 0.07, // og så skævt højst, rad
  sigtF: 8, // først så tæt på fører den ham ind på midten, m
  skub: 1.2, // det lille skub på rampen, højst, m/s²
  las: 1000, // låsen på midten, N/m
  lasD: 170, // N pr. m/s
  lasM: 200, // og højst, N
  kropM: 90, // og på kroppen, N
  ud: 4.2, // så hårdt sætter han selv fra til siden, m/s²
  udHop: 10, // og i et pop
  udT: 0.06, // så længe lægger han vægten til siden, før han letter, sekunder
  glat: 0.12, // så meget af railets greb på tværs slipper han, når han selv vil af. Grebet er op til 0,3 gange trykket (rider.js, #railForces)
  udV: 0.15, // skiene peger lidt ud mod den side, rad
  slutT: 0.28, // så lang tid før enden begynder han at rette skiene ud efter et slide
  snurT: 0.3, // så lang tid før enden sætter han af i et snurreafsæt
  snurG: 1.2, // og så hårdt
  snurW: 9.5, // hurtigere end det kan han ikke nå at snurre, rad/s
  ben: 0.35, // så meget må hofterne rette et spin til, før han rammer railet, rad
  drejW: 8, // så hurtigt drejer han højst skiene på railet, rad/s
  forud: 0.04, // sekunder: kroppens drejning bremses så lang tid i forvejen
  vrid: 0.7, // så stor en del af skienes drejning bliver overkroppen tilbage
  samlA: 25, // fødderne er samlet på railet op til denne vinkel, grader
  samlB: 55, // og i normal afstand fra denne
  trinT: 0.04, // så langt frem kigger benene efter kanten af rampen, sekunder
  egen: 2.5, // så hurtigt retter han op til sin egen linje, 1/s
  folg: 0.04, // sekunder: så meget af drejningen løber videre, når skiene rammer
};
const KVART = Math.PI / 2,
  bv = new Vector3();

/**
 * Hjælpen omkring rails. Spilleren bestemmer selv, om han vil op på et rail, hvordan skiene står på det, og hvornår han går af.
 * Alt det, der trækker (sigte, lås og hofternes finjustering før et spin lander), følger skyderen `Rail lock`: 0 = ingen hjælp, 1 = normal.
 * Vinkler på railet er set oppefra i forhold til railets retning: 0 = lige frem, + = snuderne til højre.
 */
export class Railhjaelp {
  constructor(c) {
    this.c = c;
    this.board = c.r.gear === 'board';
    this.sigte = 0; // sigter han tydeligt efter et rail? 0-1
    this.mod = null; // det rail, han sigter efter, og hvor langt der er til det
    this.pindT = 9; // sekunder siden venstre pind sidst blev rørt
    this.egen = null; // hans egen linje forbi et rail: { x, z, hd }
    this.givet = null; // hans egen fart til siden, før hjælpen begyndte
    this.skyld = null; // den fart, hjælpen skylder ham tilbage
    // højre pind
    this.hold = 0; // det seneste ønske
    this.anker = this.stille = 0;
    this.styrer = false; // drejer pinden skiene lige nu?
    this.laast = false; // pinden er stadig ude efter et kast før railet, og så tæller den først igen, når den har været hjemme
    // kast før railet
    this.kast = 0; // retningen: 1 = snuderne til højre
    this.kastT = 9;
    this.drejet = 0; // så langt er skiene drejet den vej siden kastet, rad
    this.hd = 0;
    // på railet
    this.paa = null; // det rail, han står på eller lige har sluppet
    this.siden = 9; // sekunder siden skiene sidst rørte det
    this.paaT = 0; // sekunder siden han landede på det
    this.th = 0; // den vinkel, spilleren har valgt
    this.maal = 0; // og den, skiene er på vej til lige nu
    this.nu = 0; // den, de har
    this.base = 0; // 0 = han kører forlæns ind, pi = baglæns
    this.rest = 9; // sekunder til enden
    this.ud = 0; // på vej af til siden: + = til højre. Størrelsen er, hvor hårdt han sætter fra
    this.udT = 0; // så længe har han villet det
    this.hop = 0; // siden, han popper af til
    this.snur = null; // snurrer af for enden: { d, w }
    this.ret = undefined; // retter skiene ud for enden: så længe er han i luften bagefter
    this.saml = 0; // samler han fødderne til en 50-50? 0-1
    this.smal = 0.11; // så langt ude står hver fod så, m
  }

  /** Styrken af alt det, der hjælper: skyderen i menuen. */
  get styrke() {
    return Math.min(1, this.c.tw.railLock);
  }

  /** Kaldes i hvert styringsskridt, før kropsholdningen regnes. */
  tick(dt, input) {
    const c = this.c,
      paa = c.onRail && c.rail ? c.rail : null;
    this.pindT = Math.abs(input.lean) > 0.12 ? 0 : this.pindT + dt;
    this.#pind(dt, input);
    this.#kastet(dt);
    this.paaT += dt;
    if (paa) {
      this.nu = this.#vinkel(paa.dir);
      if (this.paa !== paa.rail || this.siden > 1 || (this.siden > 0.25 && this.hop)) this.#landet(paa.rail, input); // et kort svæv over et knæk er ikke en ny landing
      this.siden = 0;
      this.rest = (paa.rail.len - paa.s) / Math.max(1, Math.abs(paa.v));
    } else this.siden += dt;
    this.#afsted(dt, input, paa);
    this.#fod(dt, paa);
  }

  /** Er skiene ikke næsten på tværs, skal de begge være på railet: samlede fødder, helt tæt på et tyndt rør, også i et kort svæv over et knæk. Ellers får han det mellem benene. */
  #fod(dt, paa) {
    const c = this.c,
      naer = !c.grounded && c.railNear ? c.railNear : null,
      rl = paa?.rail ?? naer?.rail ?? this.mod?.rl,
      a = paa ? this.nu : naer ? this.#vinkel(naer.seg) : 0,
      flad = 1 - smooth(K.samlA * DEG, K.samlB * DEG, Math.min(Math.abs(a), Math.PI - Math.abs(a)));
    let lige = 0;
    if (paa) lige = flad;
    else if (naer) lige = flad * smooth(0.6, 0.35, naer.t);
    else if (this.siden < 0.3) lige = this.saml;
    else if (this.mod && c.grounded) lige = this.sigte * smooth(5, 2.5, this.mod.d);
    if (rl) this.smal = rl.hw < 0.1 ? 0.062 : 0.11;
    this.saml = damp(this.saml, this.board || (this.ud && !paa) ? 0 : lige, paa || naer ? 14 : 9, dt);
  }

  /** Står han på et rail, eller er han i et kort svæv på vej ned på det igen? */
  get ombord() {
    return this.siden < 0.1 || (this.siden < 1 && !this.c.grounded && this.c.railNear?.rail === this.paa);
  }

  /** 0 = lige på vej af railet, 1 = fri af det. */
  get fri() {
    return this.ud ? smooth(0.35, 0.6, this.siden) : 1;
  }

  /** Så længe er han i luften, fra han slipper enden, til han rammer sneen. pop = fart opad fra et afsæt. */
  #svaev(pop) {
    const { rail, v } = this.c.rail,
      e = rail.seg.at(-1);
    return clamp(
      ballistic(
        this.c.terrain,
        { x: e.ax + e.dx * e.l, y: e.ay + e.dy * e.l + 0.05, z: e.az + e.dz * e.l },
        { x: e.dx * v, y: e.dy * v + pop, z: e.dz * v },
        0.004,
        1 / 40,
        4,
      ).t,
      0.2,
      1.5,
    );
  }

  /** Højre pind: den gælder, mens den føres ud, og når den holdes stille. På vej hjem gælder den ikke, så skiene bliver stående, når den slippes. */
  #pind(dt, input) {
    const x = clamp(input.tx, -1, 1),
      a = Math.abs(x);
    if (Math.abs(x - this.anker) > 0.05) {
      this.anker = x;
      this.stille = 0;
    } else this.stille += dt;
    if (a <= 0.12) this.laast = false;
    this.styrer =
      a > 0.12 && !this.laast && (x * this.hold <= 0 || a >= Math.abs(this.hold) - 0.03 || this.stille > 0.1);
    if (this.styrer) this.hold = x;
    else if (a <= 0.12) this.hold = 0;
  }

  /** Husker et kast fra sneen, til han lander, og tæller, hvor langt skiene er drejet. */
  #kastet(dt) {
    const c = this.c,
      hd = Math.atan2(c.skiF.x, -c.skiF.z);
    if (c.throwing && !c.onRail && this.siden > 0.3 && Math.abs(c.throwDir.x) > 0.5) {
      const d = Math.sign(c.throwDir.x);
      if (this.kastT > 0.05 || d !== this.kast) {
        this.kast = d;
        this.drejet = 0;
      }
      this.kastT = 0;
    } else this.kastT += dt;
    this.drejet += wrapPi(hd - this.hd) * this.kast;
    this.hd = hd;
    if (c.grounded && !c.onRail && this.kastT > 0.5) this.kast = 0;
  }

  /** Skiene har lige ramt railet. Vinklen er den, han kommer med. Et kast, der ikke er nået rundt endnu, bliver til et slide i den retning. */
  #landet(rl, input) {
    const c = this.c,
      d = this.kast,
      om = -c.r.wb.dot(c.n); // kroppens drejning mod højre
    this.paa = rl;
    this.paaT = 0;
    this.snur = null;
    this.ret = undefined;
    this.hop = this.ud = 0;
    this.th = this.nu;
    if (d) {
      this.th += this.drejet < 60 * DEG ? d * (KVART - this.drejet) : clamp(om * K.folg, -0.2, 0.2);
      this.laast = Math.abs(input.tx) > 0.12;
      this.styrer = false;
    }
    this.maal = this.th;
    // Hvad er lige ud for ham nu? Holder han pinden til siden, er det den vej, han allerede har drejet.
    // Kigger brystet allerede ned ad railet (som i en 270 ind), er det forlæns. Ellers ville han vride kroppen den forkerte vej og skubbe skiene med.
    const s = d || Math.sign(Math.sin(this.th)) || 1,
      paaTvaers = Math.abs(Math.cos(this.th)) < 0.64,
      bryst = Math.cos(this.#vinkel(rl.seg[0], c.r.axis(2, 2, bv).negate()));
    this.base =
      (paaTvaers && Math.abs(bryst) > 0.5 ? bryst : Math.cos(paaTvaers ? this.th - s * KVART : this.th)) >= 0
        ? 0
        : Math.PI;
    this.kast = 0;
  }

  /** Venstre pind til siden, eller et pop: han sætter selv fra og går af i den side. */
  #afsted(dt, input, paa) {
    const c = this.c,
      l = clamp(input.lean, -1, 1);
    if (!paa) {
      this.udT = 0;
      if (c.grounded && this.siden > 0.3) this.ud = this.hop = 0;
      return;
    }
    if (c.popT > 0 && !c.throwing && c.popAge < this.paaT) {
      if (!this.hop) {
        // Hvilken side? Pinden først, så den vej kroppen allerede hænger, og ellers den vej, han kigger
        const h = this.#side(paa.dir),
          y = (c.r.com.x - paa.dir.ax) * h.x + (c.r.com.z - paa.dir.az) * h.z;
        this.hop =
          Math.abs(l) > 0.12
            ? Math.sign(l)
            : Math.abs(Math.sin(this.nu)) > 0.4
              ? Math.sign(Math.sin(this.nu))
              : Math.abs(y) > 0.03
                ? Math.sign(y)
                : -c.hvT || 1;
      }
      this.ud = this.hop;
    } else if (!this.hop) {
      this.ud = Math.sign(l) * smooth(0.15, 0.6, Math.abs(l));
      // Først lægger han vægten til siden, og så letter han selv på skiene. Ellers bliver den bagerste ski hængende på railet og vælter ham
      this.udT = Math.abs(this.ud) > 0.5 ? this.udT + dt : 0;
      if (this.udT > K.udT && c.popT <= 0 && !c.throwing) {
        c.hopAf();
        this.hop = Math.sign(l);
        this.ud = this.hop;
      }
    }
  }

  /** Railets højre side, vandret. */
  #side(q) {
    const h = Math.hypot(q.dx, q.dz);
    return { x: -q.dz / h, z: q.dx / h };
  }

  /** Skienes vinkel mod railet, eller en anden retnings. */
  #vinkel(q, f = this.c.skiF) {
    const h = this.#side(q);
    return Math.atan2(f.x * h.x + f.z * h.z, f.x * h.z - f.z * h.x);
  }

  /**
   * Siden af en snerampe er stejl og kun en meter bred. Stiller han sig vinkelret på den, ligger han ned, når han rammer den flade sne nedenfor.
   * Så her holder han kroppen i lod til siden og kanter skiene ind i skrænten. Den ændrer kun balancen, aldrig vejen. n = sneens normal, S = sneen lige foran ham.
   */
  lod(n, S) {
    const k = S.k;
    if (k?.kind !== 'railramp' || !this.c.grounded || this.c.onRail) return n;
    const t = n.x * k.c + n.z * k.n, // hældningen på tværs af rampen
      w = smooth(0.08, 0.3, Math.abs(t));
    n.x -= k.c * t * w;
    n.z -= k.n * t * w;
    return n.normalize();
  }

  /**
   * Kanten af en snerampe er smallere end afstanden mellem skiene, så den ene ski kan stå 0,3 m højere end den anden.
   * Så måles sneen under hver ski i stedet for midt imellem dem: det øverste ben bøjes, det nederste strækkes, og begge ski bærer. Svaret er hældningen på tværs, eller undefined, når der ikke er en rampe.
   */
  trin() {
    const c = this.c,
      T = c.terrain,
      { feet: p, vcom: v } = c.r,
      b = c.right,
      x = p.x + v.x * K.trinT,
      z = p.z + v.z * K.trinT,
      w = 0.17;
    if (!T.rails.some((rl) => rl.rampK && this.#ved(rl.rampK, x, z))) return undefined;
    return clamp(
      (T.height(x - b.x * w, z - b.z * w) - T.height(x + b.x * w, z + b.z * w)) / (2 * w) - (b.y || 0),
      -1.2,
      1.2,
    );
  }

  /** Er stedet på eller lige ved siden af en snerampe? */
  #ved(k, x, z) {
    const dx = x - k.x0,
      ds = -z - k.s0,
      u = dx * k.n + ds * k.c;
    return u > -0.5 && u < k.L + 0.5 && Math.abs(dx * k.c - ds * k.n) < 3;
  }

  /** På sneen: sigter han tydeligt efter et rail, får han et lille skub det sidste stykke ind på midten. */
  sigt(input) {
    const c = this.c,
      r = c.r,
      v = r.vcom,
      p = r.com;
    this.sigte = 0;
    this.mod = null;
    for (const rl of c.terrain.rails) {
      const k = rl.rampK;
      if (!k) continue;
      const g = rl.seg[0],
        h = this.#side(g),
        ux = h.z,
        uz = -h.x,
        d = -((p.x - g.ax) * ux + (p.z - g.az) * uz);
      if (d < -0.3 || d > k.L + 6) continue;
      const lat = (p.x - g.ax) * h.x + (p.z - g.az) * h.z,
        vl = v.x * h.x + v.z * h.z,
        va = v.x * ux + v.z * uz;
      if (va < 2.5) continue;
      const w =
        (1 - smooth(K.sideM - 0.15, K.sideM, Math.abs(lat))) * (1 - smooth(K.vink * 0.7, K.vink, Math.abs(vl / va)));
      if (w <= 0) continue;
      this.sigte = w * (1 - smooth(0.08, 0.15, Math.abs(input.lean))) * smooth(0.1, 0.4, this.pindT); // rører han pinden, vil han noget andet
      this.mod = { rl, d };
      const help = this.sigte * this.styrke;
      if (help <= 0) {
        // Han tager selv over: den fart til siden, hjælpen har givet ham, får han tilbage, så pinden virker, som om der ikke var noget rail
        if (this.givet && this.pindT < 0.1) {
          const dv = vl - this.givet.vl;
          this.skyld = dv * input.lean < 0 ? { v: -dv, x: h.x, z: h.z } : null;
        }
        this.givet = null;
        return;
      }
      // Et punkt på linjen foran skiene, og den lille drejning, der fører derhen
      const aim = clamp(-lat / Math.max(3, d), -0.06, 0.06) * smooth(K.sigtF + 1, K.sigtF - 1, d), // længere ude kører han bare lige frem
        turn = clamp((aim - Math.atan2(vl, va)) * 2.2, -0.12, 0.12);
      c.steerRail = Math.atan((c.speed * turn) / c.tw.gravity) * help * smooth(0.3, 1.5, d);
      c.linjeHd = Math.atan2(ux, -uz);
      c.railSide = { x: h.x, z: h.z, v: aim * va, w: help };
      this.givet ??= { vl, x: h.x, z: h.z }; // hans egen fart til siden, da hjælpen begyndte
      return;
    }
    this.givet = null;
    this.#forbi();
  }

  /**
   * Kører han forbi et rail med pinden i ro, holder han bare den linje, han selv kom med, også når siden af rampen skubber lidt til ham.
   * Uden det driver han op til en halv meter til en tilfældig side, og når det er mod railet, føles det som et træk. Rører han pinden, slipper den med det samme.
   */
  #forbi() {
    const c = this.c,
      { com: p, vcom: v } = c.r;
    let side; // så langt til højre for et rail kører han
    if (this.pindT >= 0.45 && this.siden >= 1 && !c.throwing && c.speed >= 4)
      for (const rl of c.terrain.rails) side ??= this.#langs(rl, p);
    if (side === undefined || c.steerRail * side > 0) {
      this.egen = null; // linjen mod næste hop må gerne føre ham væk fra railet, men aldrig ind mod det
      return;
    }
    const e = (this.egen ??= { x: p.x, z: p.z, hd: Math.atan2(v.x, -v.z) }),
      ux = Math.sin(e.hd),
      uz = -Math.cos(e.hd),
      ude = (p.x - e.x) * -uz + (p.z - e.z) * ux,
      lat = ude * side > 0 ? 0 : ude,
      aim = clamp(-lat / 5, -0.06, 0.06),
      turn = clamp((aim - Math.atan2(v.x * -uz + v.z * ux, v.x * ux + v.z * uz)) * K.egen, -0.2, 0.2);
    if (!lat) {
      // Er han kommet længere væk fra railet, er det hans nye linje. Han styrer aldrig tilbage mod det
      e.x = p.x;
      e.z = p.z;
    }
    c.linjeHd = e.hd;
    c.steerRail = Math.atan((c.speed * turn) / c.tw.gravity) * this.styrke * smooth(0.05, 0.3, c.landT);
  }

  /** Hvor langt til højre er han, når han er ud for et rail eller dets rampe og højst 3 m til siden? Ellers undefined. */
  #langs(rl, p) {
    const g = rl.seg[0],
      h = this.#side(g),
      x = p.x - g.ax,
      z = p.z - g.az,
      s = x * h.z - z * h.x;
    const lat = x * h.x + z * h.z;
    return s > -(rl.rampK ? rl.rampK.L + 6 : 0) && s < rl.len + 2 && Math.abs(lat) < 3 ? lat : undefined;
  }

  /** Skub til siden, kun med noget under skiene: det lille skub på rampen, og hans eget afsæt, når han vil af railet. */
  skub(dt, acc, lf) {
    const c = this.c,
      r = c.r;
    if (c.onRail && c.rail && this.ud) {
      const h = this.#side(c.rail.dir),
        A = this.ud * (this.hop ? K.udHop : K.ud) * lf;
      acc.x += h.x * A;
      acc.z += h.z * A;
      return;
    }
    if (this.skyld) {
      const q = this.skyld,
        A = clamp(q.v * 8, -K.skub, K.skub) * lf;
      acc.x += q.x * A;
      acc.z += q.z * A;
      q.v -= A * dt;
      if (Math.abs(q.v) < 0.02 || this.pindT > 0.1) this.skyld = null;
      return;
    }
    const s = c.railSide;
    if (!s) return;
    const vl = ((r.vcom.x + r.vfeet.x) * s.x + (r.vcom.z + r.vfeet.z) * s.z) * 0.5,
      M = s.max ?? K.skub,
      A = clamp((s.v - vl) * (s.g ?? 4.5), -M, M) * lf * s.w;
    acc.x += s.x * A;
    acc.z += s.z * A;
  }

  /** På railet: hvor hurtigt skal skiene dreje? (+ = mod venstre, set oppefra) */
  drej(dt, input) {
    const c = this.c,
      th = this.nu;
    c.railAng = Math.min(Math.abs(th), Math.PI - Math.abs(th));
    if (this.styrer) this.th = this.base + this.hold * KVART;
    const paa = Math.abs(input.tx) > 0.5;
    if (!this.ud && !this.snur && paa && this.rest < K.snurT && c.popT <= 0) this.#snurAf(Math.sign(input.tx));
    if (this.snur) return -this.snur.d * this.snur.w * smooth(0, 0.8, c.throwT / c.thrDur);
    this.maal = this.th;
    if (this.ud)
      this.maal = this.#lige() + this.ud * K.udV; // på vej af: skiene lige, så de kan slippe railet
    else if (this.rest < K.slutT && !paa && (c.railAng > 25 * DEG || this.ret)) {
      // For enden begynder han at rette skiene ud, i ét roligt træk: de skal først være lige, når han lander
      this.ret ??= this.#svaev(0.3);
      this.maal = this.#lige();
      return -wrapPi(this.maal - th) / Math.max(0.15, this.rest + this.ret - 0.06);
    }
    // Kroppen er tung: den bremses, før skiene er henne, ellers drejer han forbi, hvis han letter imens
    const e = wrapPi(this.maal - th),
      om = -c.r.wb.dot(c.n) * K.forud * smooth(0.1, 0.4, Math.abs(e));
    return clamp((om - e) * 9, -K.drejW, K.drejW);
  }

  /** Den nærmeste vej lige ud. Midt imellem er det den, han kom med. */
  #lige() {
    return Math.abs(wrapPi(this.nu - this.base)) < 105 * DEG ? this.base : this.base + Math.PI;
  }

  /** Højre pind holdt ud over enden: han sætter af og snurrer videre samme vej, 270 grader, hvis der er tid, og ellers 90. */
  #snurAf(d) {
    const c = this.c,
      T = this.#svaev(1.2) + this.rest * 0.5,
      frem = wrapPi(this.nu - this.base) * d, // så langt er han drejet den vej
      stor = 2 * Math.PI - frem,
      A = stor / T <= K.snurW ? stor : stor - Math.PI,
      w = clamp(A / T, 2, K.snurW);
    this.snur = { d, w, A };
    c.snurAf(d, (3.4 * K.snurG * c.r.inertiK * w) / (26 * c.tw.throwPower), clamp(this.rest, 0.1, 0.25));
    c.spinGoal = A;
  }

  /** Overkroppen på railet: den bliver ved med at vende ned ad railet, mens skiene drejer under den. Den går i gang sammen med skiene, så de skubber fra mod hinanden, og kroppen ikke kommer til at snurre. Vinkel mellem skier og skuldre, + = mod venstre. */
  vrid() {
    const a = wrapPi(this.maal - this.base);
    return (Math.abs(a) > KVART ? Math.sign(a) * (Math.PI - Math.abs(a)) : a) * K.vrid;
  }

  // ---- i luften

  /** Rammer skiene railet, når tyngdepunktet er `lat` ved siden af midten? */
  rammer(rl, lat) {
    return Math.abs(lat) < rl.hw + 0.2 && !(this.paa === rl && this.siden < 1 && (this.ud || this.hop));
  }

  /** Hvor meget må hofterne rette, før skiene rammer? e = vejen fra skiene til railets retning, wn = drejningen. Kun et spin, der næsten passer, og kun lidt. */
  ben(e, wn) {
    if (this.ombord && !this.hop) return clamp(wrapPi(e - this.th), -0.6, 0.6); // et kort svæv over et knæk: hold skiene, som han har sat dem
    const r = e - Math.round(e / KVART) * KVART,
      h = e - Math.round(e / Math.PI) * Math.PI;
    if (Math.abs(wn) > 1.2 || this.kast) return clamp(r, -K.ben, K.ben) * this.styrke;
    return Math.abs(h) < 20 * DEG ? h * this.styrke : 0;
  }

  /** Lander hoppet foran på et rail? Så må et kast også gå op i kvarte omgange, og svaret er, hvor meget tidligere han lander end på sneen, i sekunder. Ellers undefined. */
  foran() {
    const { lip, terrain } = this.c,
      p = lip?.pred;
    if (lip?.k.kind !== 'kicker' || !p || p.none) return undefined;
    for (const rl of terrain.rails) {
      const g = rl.seg[0],
        h = this.#side(g),
        x = p.x - g.ax,
        z = p.z - g.az,
        s = x * h.z - z * h.x;
      if (rl.rampK || s < -4 || s > rl.len || Math.abs(x * h.x + z * h.z) > rl.hw + 0.2) continue;
      const q = rl.seg.findLast((q) => (p.x - q.ax) * q.dx + (p.z - q.az) * q.dz >= 0) ?? g,
        top = q.ay + (((p.x - q.ax) * q.dx + (p.z - q.az) * q.dz) / Math.hypot(q.dx, q.dz) ** 2) * q.dy; // rørets top lige dér, hvor han ville have ramt sneen
      return clamp(((top - p.y) * p.ny) / Math.max(1, -p.vn), 0, 0.3);
    }
    return undefined;
  }

  /** Railet holder kun lidt på midten af skien, og slet ikke, når han er på vej af. */
  laas() {
    const c = this.c,
      { r, tw } = c,
      q = c.rail.dir,
      h = this.#side(q),
      k = c.popT > 0 ? 0 : tw.railLock * (1 - Math.abs(this.ud));
    // På vej af: railet holder skiene på tværs med op til 0,3 gange trykket. Det er godt i et slide, men når han vil af, bliver skiene hængende, og kroppen vælter ud over dem. Så her slipper en del af grebet.
    if (this.ud)
      for (const s of r.skis)
        if (!s.released) {
          const F = this.ud * K.glat * s.rail;
          r.phys.v.Set(h.x * F, 0, h.z * F);
          r.bodies[s.mid].AddForce(r.phys.v);
        }
    if (k <= 0) return;
    const y = (r.feet.x - q.ax) * h.x + (r.feet.z - q.az) * h.z - c.butter.tvaers,
      vy = r.vfeet.x * h.x + r.vfeet.z * h.z,
      cy = (r.com.x - q.ax) * h.x + (r.com.z - q.az) * h.z,
      cv = r.vcom.x * h.x + r.vcom.z * h.z,
      F = clamp(-(K.las * y + K.lasD * vy), -K.lasM, K.lasM) * k,
      C = clamp(-(K.las * 0.2 * cy + K.lasD * 0.6 * cv), -K.kropM, K.kropM) * k,
      v = r.phys.v;
    for (const s of r.skis)
      if (!s.released) {
        v.Set((h.x * F) / r.skis.length, 0, (h.z * F) / r.skis.length);
        r.bodies[s.mid].AddForce(v);
      }
    v.Set(h.x * C, 0, h.z * C);
    r.bodies[0].AddForce(v);
    c.lockN = F + C;
  }
}
