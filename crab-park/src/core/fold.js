import { Quaternion, Vector3 } from 'three';
import { AX, DEG, clamp, lerp, qAxis, smooth } from './math.js';

const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);

/**
 * Stillingerne. Vinkler i grader, mål i meter for en krop på 1,78 m.
 * ext = benlængde, bag = hoften bag fødderne, pel/ryg = bækken og ryg fremad (ryggen kan højst 60), hage = hagen ned mod brystet, fod = halv afstand mellem fødderne,
 * ned/ud = hånden på skinnebenet: så langt nede fra knæet (0-1) og ud til siden.
 * Flip og spin har hver sin tuck og hver sin strakte krop, for de drejer om hver sin akse:
 * Et flip går hurtigst, når kroppen er en kugle (inerti 5,4 mod 8-17 med pindene i midten), og langsomst, når den er lang (17,8).
 * I et spin bremser knæ og albuer, der er langt ude fra længdeaksen (5,0), og en rank, smal krop går hurtigst (1,9 mod 4-5 i midten). Kuglen ville vælte ud af sin egen akse, for så er længdeaksen den midterste af de tre.
 */
const FLIP = { ext: 0.24, bag: 0.118, pel: 13, ryg: 55, hage: 28, fod: 0.1, ned: 0.48, ud: 0.055 },
  SPIN = { ext: 0.45, bag: 0.12, pel: 40, ryg: 34, hage: 20, fod: 0.14, ned: 0.16, ud: 0.14 },
  LANG = { ext: 0.997, bag: 0, pel: -4, ryg: -8, hage: 0, fod: 0.085 }, // et flip: langt og med et let svaj
  RANK = { ext: 0.997, bag: 0, pel: -2, ryg: -5, hage: 0, fod: 0.07 }, // et spin: mere svaj gør kroppen op til 10 % tungere at dreje
  SKAEV = [0.05, -0.06], // den ene hånd lidt lavere end den anden, så det ikke bliver en mannequin
  // Hænderne i strakt, set fra brystet: lange arme ned langs lårene, i flip og spin. Samlet foran maven går et spin 6 % hurtigere, men så bukker albuerne, og det ligner en T-rex.
  SIDE = [V(-0.215, -0.5, 0.02), V(0.215, -0.51, -0.03)],
  // højre albues retning i flip og i spin: i en tuck til spin peger de ud til siden, og strakt ligger de ind til ribbenene
  ALBUE = [V(0.85, -0.25, 0.35), V(1, 0.4, 0.1)],
  RIBBEN = [V(0.55, -0.35, 0.75), V(0.5, -0.7, 0.5)],
  // Så hurtigt følger hver del med, 1/s. Benene først, så ryggen, og armene og hovedet til sidst. Det er forskellen på en krop og en robot.
  FART = [29, 26, 23];

/** Er pinden ført et nyt sted hen? Den har været sluppet, er på den anden side, eller er trykket tydeligt længere ud. At den er på vej hjem, tæller ikke. */
const ny = (x, x0) => Math.abs(x) < 0.15 || x * x0 < 0 || Math.abs(x) > Math.abs(x0) + 0.3;

/**
 * Fold: med begge pinde lodret hver sin vej folder han sig sammen (tuck, -1) eller strækker sig ud (+1) i luften.
 * Her bestemmes kun, hvor kroppen vil hen. Musklerne flytter den, impulsmomentet er det samme, og derfor ændrer farten på rotationen sig af sig selv.
 */
export class Fold {
  constructor(c) {
    this.c = c;
    this.paa = false; // folder spilleren lige nu?
    this.holdt = 0; // så længe har pindene stået hver sin vej, sekunder
    this.v0 = 0; // pindene, som de stod, da han slap sneen
    this.h0 = 0;
    this.nyV = false; // er venstre og højre pind ført et nyt sted hen siden?
    this.nyH = false;
    this.efter = false; // landede han med pindene holdt?
    this.v = 0; // det, spilleren beder om lige nu, -1 til 1
    this.w = [0, 0, 0]; // så langt er ben, ryg og arme nået
    this.dw = [0, 0, 0];
    this.k = 0; // så meget har spilleren overtaget styringen af farten fra hjælpen, 0-1
    this.ned = 0; // så langt er han med at strække benene ned mod sneen, 0-1
    this.flip = true; // et flip eller et spin? De har hver sin tuck og hver sin strakte krop
    this.form0 = null; // hjælpens form, da folden begyndte
    this.hoved = null; // blikket uden fold
    this.greb0 = null; // grebets form uden fold
  }

  /**
   * Vil spilleren folde, eller står pindene der bare? På sneen betyder de noget andet: venstre er butter, og højre er kastet, og begge kan stadig være holdt, når han slipper kanten.
   * Derfor tæller det, om en pind er ført derhen på ny. Er begge det, begynder folden med det samme. Er kun venstre, skal stillingen holdes 0,1 s. Holder han stadig venstre fra sneen, skal der gå 0,4 s efter kanten, for højre pind kan være på vej over i et sent kast.
   * Står højre pind stadig, hvor kastet sluttede, vælger og tweaker venstre pind grebet, som den plejer. Så folder han ikke med en knap til hånden holdt nede.
   */
  #vil(dt, input) {
    const c = this.c,
      f = clamp(input.fold ?? 0, -1, 1);
    if (!c.fly || c.crashed) {
      this.efter &&= Math.abs(f) >= 0.06 && c.landT < 1;
      this.paa = this.nyV = this.nyH = false;
      this.holdt = 0;
      this.v0 = input.fore;
      this.h0 = input.ty;
      return 0;
    }
    const kast = c.throwT < 0.22; // kastet er stadig på vej over
    if (kast) this.h0 = input.ty;
    this.nyV ||= ny(input.fore, this.v0);
    this.nyH ||= !kast && ny(input.ty, this.h0);
    if (Math.abs(f) < 0.06 || (!this.nyH && Math.max(input.handL, input.handR) > 0.35)) {
      this.paa = this.efter = false;
      this.holdt = 0;
      return 0;
    }
    this.holdt += dt;
    this.paa ||= this.nyV ? this.nyH || this.holdt > 0.1 : c.airT > 0.4;
    this.efter = this.paa;
    return this.paa ? f : 0;
  }

  /** Læser pindene og flytter kroppen blødt. Giver de pinde videre, resten af styringen skal se. Er folden ikke i brug, er det præcis dem, der kom ind. */
  tick(dt, input) {
    const c = this.c,
      w = this.w,
      d = this.dw;
    if (c.r.gear === 'board') return input;
    // giv hjælpen sine egne tal tilbage, før den regner videre på dem
    if (this.hoved) {
      c.p.head.copy(this.hoved);
      this.hoved = null;
    }
    if (this.greb0 !== null) {
      c.grabI = this.greb0;
      this.greb0 = null;
    }
    const v = (this.v = this.#vil(dt, input)),
      // Lige før sneen rækker han benene ned, også når pindene holdes. Skiene rammer ca. 0,1 s før tyngdepunktets beregnede tid, så han har 0,3 s til det. Rotationen reddes ikke for ham.
      ned = (this.ned = smooth(0.42, 0.26, c.pred && !c.pred.none ? c.pred.t : 9)),
      maal = v * (1 - ned);
    const ud = this.efter ? this.#uden(input) : input;
    if (!v && !w[0] && !w[1] && !w[2]) return ud;
    if (!this.form0) {
      this.form0 = { tuck: null, arme: c.armsIn, tuckR: c.tuckR, armR: c.armR };
      this.flip = !!c.flipping;
    }
    let ro = !maal;
    for (let i = 0; i < 3; i++) {
      const q = c.fly && !ned ? FART[i] : 40;
      d[i] += (q * q * (maal - w[i]) - 2 * q * d[i]) * dt;
      w[i] = clamp(w[i] + d[i] * dt, -1, 1);
      if (Math.abs(w[i]) > 1e-3 || Math.abs(d[i]) > 1e-2) ro = false;
    }
    if (ro) w[0] = w[1] = w[2] = d[0] = d[1] = d[2] = 0;
    this.k = smooth(0, 0.3, Math.abs(w[0]));
    if (ro && !v) this.form0 = null;
    // Nu er det spilleren, der bestemmer farten. Hjælpen glemmer, hvor mange omgange den gik efter, og vælger igen fra der, hvor han er, når pindene slippes.
    if (this.k > 0) {
      c.spinGoal = undefined;
      c.tuckI = (c.tuckI ?? 0) * (1 - this.k);
      if (this.k > 0.5) c.rest = undefined;
    }
    return ud;
  }

  /** Pindene uden det, de ellers betyder i luften, i samme grad som de folder. Holder han dem stadig, når han lander, er det heller ikke en butter og et kast. */
  #uden(input) {
    const c = this.c,
      s = 1 - Math.min(1, Math.abs(input.fold)),
      u = (this.inp ??= {});
    Object.assign(u, input);
    u.fore = input.fore * s;
    u.ty = input.ty * s;
    // er han ved at vælge et greb, tæller venstre pind til siden stadig: Mute eller Stale i en tuck
    const vaelger = (input.handL > 0.35 && !c.grabKey[0]) || (input.handR > 0.35 && !c.grabKey[1]);
    u.lean = vaelger && Math.abs(input.lean) > 0.6 ? input.lean : input.lean * s;
    return u;
  }

  /** Hjælpens form i luften holdes, som den var, da folden begyndte. Ellers ville den modarbejde en halv fold ved at strække kroppen, når den drejer hurtigere. */
  form(tuck) {
    const f = this.form0;
    if (!f) return tuck;
    const c = this.c,
      k = this.k;
    f.tuck ??= tuck;
    c.armsIn = lerp(c.armsIn, f.arme, k);
    c.tuckR = lerp(c.tuckR, f.tuckR, k);
    c.armR = lerp(c.armR, f.armR, k);
    // Hjælpen lader ellers hånden vente, hvis et greb ville få ham til at rulle for langt. Nu er det spilleren, der bestemmer farten.
    if (k > 0.5) c.openIn = undefined;
    // Med hånden på skien er det grebet, der gøres mere samlet eller strakt, så langt hånden kan nå. Om kroppens længde er det omvendt: samlet er tungt at dreje.
    if (c.grabI !== undefined) {
      const [mindst, stoerst] = this.flip ? [4, 11] : [2.8, 6];
      this.greb0 = c.grabI;
      c.grabI = lerp(c.grabI, this.w[0] < 0 === this.flip ? mindst : stoerst, Math.abs(this.w[0]));
    }
    const t = lerp(tuck, f.tuck, k);
    return this.v ? lerp(t, 0.2, this.ned) : t;
  }

  /** Samlet, eller med armene helt inde, er der intet at styre med i vinden. Luftens hjælp til at rette aksen op viger derfor, og impulsmomentet er præcis det samme gennem hele folden. */
  get vind() {
    return 1 - this.k;
  }

  /** Stillingen: bland den planlagte krop over i tuck eller strakt. Har han fat i skien, bestemmer grebet. */
  krop(P) {
    const [a, b, h] = this.w;
    if (!a && !b && !h) return;
    const c = this.c,
      r = c.r,
      K = r.sk.k,
      fri = 1 - Math.max(c.grabW[0], c.grabW[1]),
      A = stilling(a, this.flip),
      B = stilling(b, this.flip),
      H = stilling(h, this.flip),
      ka = Math.abs(a) * fri,
      kb = Math.abs(b) * fri,
      kh = Math.abs(h) * fri;
    P.ext = lerp(P.ext, A.ext, ka);
    P.comX = lerp(P.comX, 0, ka);
    P.comZ = lerp(P.comZ, A.bag * K, ka);
    P.pelvis.slerp(qAxis(AX, -A.pel * DEG, _q), ka);
    P.spine.slerp(qAxis(AX, -B.ryg * DEG, _q), kb);
    for (let i = 0; i < 2; i++) {
      const f = P.foot[i],
        sg = i ? 1 : -1;
      f.p.lerp(_v.set(sg * A.fod, 0, 0), ka);
      f.q.slerp(_q.identity(), ka);
      if (c.reach[i] > 0) continue;
      if (h < 0) {
        // Hånden følger det rigtige skinneben, så den når det, når benet kommer op.
        r.local(2, r.point(9 + i * 3, _v.set(sg * H.ud, (0.5 - H.ned - SKAEV[i]) * r.sk.shin, -0.1), _h), _h);
      } else _h.copy(SIDE[i]).multiplyScalar(K);
      const sh = r.sk.off.shoulder[i],
        l = _h.distanceTo(sh),
        m = (r.sk.upper + r.sk.grip) * 0.985;
      if (l > m)
        _h.sub(sh)
          .multiplyScalar(m / l)
          .add(sh);
      P.hand[i].lerp(_h, kh);
      _h.copy((h < 0 ? ALBUE : RIBBEN)[this.flip ? 0 : 1]);
      P.pole[i].lerp(_h.setX(sg * _h.x), kh);
    }
    if (h < 0) {
      this.hoved = (_hoved ??= new Quaternion()).copy(P.head);
      P.head.slerp(qAxis(AX, -H.hage * DEG, _q), 0.85 * kh);
    }
  }

  /** Lige så meget muskel, som det kræver at holde en kugle samlet, når den drejer hurtigt. */
  styrke(mult) {
    const k = Math.abs(this.w[0]);
    if (!k) return;
    const c = this.c;
    mult.hip = lerp(mult.hip, 1.35, k);
    mult.knee = lerp(mult.knee, 1.35, k);
    mult.spine = lerp(mult.spine, 1.3, k);
    if (!(c.reach[0] > 0)) mult.armL = lerp(mult.armL, 1.2, k);
    if (!(c.reach[1] > 0)) mult.armR = lerp(mult.armR, 1.2, k);
  }
}
const stilling = (w, flip) => (w < 0 ? (flip ? FLIP : SPIN) : flip ? LANG : RANK);
let _hoved = null;
const _q = new Quaternion(),
  _v = V(),
  _h = V();
