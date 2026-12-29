import { Quaternion, Vector3 } from 'three';
import { AX, DEG, clamp, damp, lerp, qAxis, smooth } from './math.js';

const V = () => new Vector3();

/**
 * Tallene er fundet ved måling med tests/sim/butter.mjs. Hvert par er [halen, snuden].
 * ud: så langt ud over enden lægges tyngdepunktet ved fuld pind, i meter fra støvlen. haeld: så meget skal skien hælde under støvlen, i grader.
 * hoejst: loftet over hældningen. bakke: ekstra læn, når bakken drejer op under ham, i meter pr. rad/s. kast: så meget mere skal et kast ud over kanten have.
 * sving: så meget mindre læner han sig ud, når han drejer hurtigt, pr. (rad/s)². Først et fast stykke i meter, så en andel af det hele. hurtigst: så hurtigt regnes han højst for at dreje, rad/s.
 */
const TAL = {
    ski: {
      ud: [0.55, 0.47],
      haeld: [17.6, 19.8],
      hoejst: 32,
      bakke: [0.1, 0.1],
      kast: [1, 1.2],
      sving: [0, 0.012],
      hurtigst: 7,
    },
    board: {
      ud: [0.41, 0.41],
      haeld: [15.5, 15.5],
      hoejst: 28,
      bakke: [0.16, 0.1],
      kast: [1.2, 1],
      sving: [0.006, 0],
      hurtigst: 99,
    },
  },
  LOEFT = 0.45, // så meget tryk skal der til, før den frie ende begynder at løfte sig
  ANKEL = 1.5; // så meget stærkere er anklerne i en butter

/**
 * Butters og press: venstre pind frem eller tilbage lægger kroppen ud over skiens ene ende. Vægten bøjer skien, og den anden ende slipper sneen.
 * Her afgøres kun, hvor kroppen vil hen, og hvor hårdt anklerne presser. Bøjningen og løftet kommer af kræfterne i sneen og i skiens led.
 */
export class Butter {
  constructor(c) {
    this.c = c;
    this.board = c.r.gear === 'board';
    this.T = TAL[this.board ? 'board' : 'ski'];
    // ---- pinden
    this.on = false; // holder spilleren pinden i en butter?
    this.vent = 0; // så længe har han villet trykke, sekunder
    this.tryk = 0; // så hårdt trykker han med pinden, 0-1
    this.hold = 0; // så længe er presset holdt, efter at han slap på vej op ad et hop, sekunder
    this.fore = 0; // pinden frem og tilbage, som balancen skal regne med. Mens presset holdes, er det den, han slap
    this.pop = false; // slap han tidligt på vej op ad et hop? Så skubber benene fra lige før kanten
    this.ned = 18; // så hurtigt lægges skien ned igen på et hop, 1/s
    this.e = 0; // den trykkede ende: 1 = snuden, -1 = halen
    this.sw = 1; // kørte han baglæns, da trykket begyndte? (-1)
    this.w = 0; // hvor meget der trykkes lige nu, 0-1
    this.dw = 0;
    this.ren = 0; // er balancehjælpen et rent moment uden skub? 0-1
    this.s = 0; // hvor meget butteren har overtaget balancen, 0-1
    // ---- kroppen og skien
    this.d = V(); // vejen fra støvlen mod den trykkede ende, langs sneen
    this.x = 0; // så langt ude skal tyngdepunktet være, m
    this.H = 0.95; // tyngdepunktets højde over støvlen, m
    this.th = 0; // så meget skal skien hælde under støvlen, rad
    this.pitch = 0; // så meget hælder den
    this.ia = 0; // langsom regulering af hældningen
    this.ix = 0; // langsom regulering af lænet
    this.last = 1; // vægten under ham, udjævnet, i forhold til kropsvægten
    this.wf = 0; // drejningens fart i anden, udjævnet
    this.n0 = V(); // sneens normal sidst
    this.nr = 0; // så hurtigt drejer bakken under ham mod den trykkede ende, rad/s
    // ---- drejning på enden
    this.f0 = V(); // skiens retning sidst
    this.om = 0; // ønsket drejning på enden, rad/s
    this.spin = null; // et kast med højre pind: { dir, x0, stor, gaaet, t }
    this.fri = true; // ingen drejning ønsket
    this.dr = 0; // så meget styrer spilleren selv drejningen, 0-1
    this.ro = 0; // det samme, men kun for den rolige drejning med venstre pind
    this.vs = 0; // så hurtigt falder kroppen til højre for fødderne, rad/s
    // ---- rails
    this.railSlut = 9; // sekunder til railet er slut
    this.railLet = 0.2; // så lang tid før enden lettes presset
    this.kryds = false; // ligger skien på tværs af railet?
    this.tvaers = 0; // så langt ved siden af railet skal fødderne være, m
    this.side = V(); // railets højre side
    this.kurve = 0; // sidekraften i en kurve i forhold til tyngden, + = mod højre
    this.fald = 0; // så meget falder railet væk under ham
  }

  /** Vil spilleren trykke, og hvor hårdt? Frem eller tilbage skal være størst, og en landing skal være på plads først. */
  #pind(dt, input) {
    const c = this.c,
      fore = clamp(input.fore, -1, 1),
      side = Math.abs(input.lean),
      m = Math.abs(fore),
      e = Math.sign(fore) * (this.on ? this.sw : c.sw),
      hop = c.lip?.k.kind === 'kicker' ? c.lip.t : 9, // sekunder til kanten af et hop
      kan = (c.grounded || (this.on && c.airT < 0.15)) && !c.crashed && input.brake < 0.2;
    if (this.on) {
      // Slipper han i det sidste halve sekund op ad et hop, holdes presset ud over kanten, så skien popper dér. Retter den sig ud før, kaster den ham væk fra sneen, og så svæver han hen over resten af rampen og mister mere fart opad, end poppet gav.
      if (this.board || m >= 0.2 || side >= 0.25) this.hold = 0;
      else if (hop < 0.55 || this.hold) this.hold += dt;
      if (this.hold && this.hold < 0.7 && kan && c.airT < 0.05) return this.tryk;
      this.hold = 0;
      if (!kan || e !== this.e || m < 0.2 || m < 0.35 * side || this.railSlut < this.railLet) {
        this.on = false;
        // Slipper han før, lægges skien roligt ned, og benene skubber fra lige før kanten.
        const tidligt = !this.board && hop > 0.55;
        this.ned = tidligt ? 10 : 18;
        this.pop = m < 0.2 && (this.board ? hop < 0.45 : tidligt && hop < 9);
      }
    } else {
      // Først når han er i lod: lige efter et sving eller en landing hælder kroppen til siden, og på den bøjede ende kan han ikke styre ind under sig selv igen.
      const skaevt = !this.board && hop < 9 ? 0.26 : 0.12, // op ad et hop er der ikke tid til at vente på, at han står helt lige
        lod = c.onRail || (Math.abs(c.phiB ?? 0) < skaevt && Math.abs(c.phi ?? 0) < skaevt),
        nede = c.landT > (c.onRail ? 0.1 : 0.6) || c.landAir < 0.3,
        vil =
          kan &&
          lod &&
          nede &&
          m > 0.25 &&
          m > 1.25 * side &&
          hop >= (this.board ? 0.3 : 0.1) &&
          (this.w < 0.05 || e === this.e) &&
          this.railSlut > 0.35;
      this.vent = vil ? this.vent + dt : 0;
      if (this.vent > (c.onRail ? 0.02 : !this.board && hop < 0.7 ? 0.03 : 0.07)) {
        this.on = true;
        this.e = e;
        this.sw = c.sw;
      }
    }
    this.fore = input.fore;
    return (this.tryk = this.on ? clamp((Math.hypot(m, side) - 0.15) / 0.85, 0.01, 1) : 0);
  }

  /** Læser pinden og flytter trykket blødt. Kaldes én gang pr. styringsskridt, før kropsholdningen regnes. */
  tick(dt, input) {
    const c = this.c,
      r = c.r,
      rl = c.onRail && c.rail ? c.rail : null,
      hop = c.lip?.k.kind === 'kicker' ? c.lip.t : null;
    this.railSlut = rl ? (rl.rail.len - rl.s) / Math.max(1, Math.abs(rl.v)) : 9;
    // Skien lægges ned, før railet er slut, så han lander fladt. På tværs af et rør er der mere at nå: skiene skal dreje lige, og fødderne ind under kroppen.
    // Med pinden frem holdes presset dér til enden, for så er kroppen foran fødderne, og han samler sig i luften. Med pinden tilbage skal han nå at rejse sig først, ellers lander han på ryggen.
    this.railLet = !this.kryds
      ? 0.2
      : this.e * this.sw > 0
        ? 0
        : clamp((0.25 * c.rail.rail.len) / Math.max(1, Math.abs(c.rail.v)), 0.2, 0.26);
    let u = this.#pind(dt, input);
    if (this.pop) {
      const b = this.board;
      if (
        this.on ||
        hop === null ||
        !c.grounded ||
        c.throwing ||
        (!b && (input.crouch > 0.2 || Math.hypot(c.wind.x, c.wind.y) > 0.25))
      )
        this.pop = false; // vrider han op, eller samler han selv benene, sætter han af på den måde
      else if (hop < (b ? 0.45 : 0.21)) {
        this.pop = false;
        if (c.popT <= 0) c.popQ = 0.1; // skubbet er færdigt lige på kanten
      }
    }
    // Uden for en butter skubber hjælpen ham lidt bagud. Lige efter et slip på vej op ad et hop kostede det 0,4 m/s, så dér er den et rent moment helt til kanten.
    if (hop === null || !c.grounded) this.ren = this.ren < 1e-3 ? 0 : damp(this.ren, 0, c.grounded ? 3 : 12, dt);
    r.glat = this.ren;
    if (!u && this.spin && c.grounded && !c.crashed) u = 0.45; // slippes pinden midt i et spin, drejer han færdig, før skien lægges ned
    if (!u && this.w < 1e-3 && Math.abs(this.dw) < 1e-2) {
      this.w =
        this.dw =
        this.s =
        this.x =
        this.th =
        this.ia =
        this.ix =
        this.om =
        this.wf =
        this.nr =
        this.tvaers =
        this.kurve =
        this.fald =
        this.dr =
        this.ro =
        this.vs =
        r.ende =
          0;
      this.spin = null;
      this.kryds = false;
      this.f0.set(0, 0, 0);
      this.n0.copy(c.n);
      return this;
    }
    const b = this.board,
      T = this.T,
      i = this.e > 0 ? 1 : 0,
      flex = Math.max(0.12, r.shape.flex * r.bloed) * c.tw.flex,
      // Så hurtigt går trykket ind og ud, 1/s. Et rail varer under et sekund, så dér går det hurtigere, og det gør det også, når han slipper lige før en kant.
      fart = rl ? 16 : hop === null ? 8 : u ? (b ? 8 : lerp(17, 8, smooth(0.35, 0.8, hop))) : this.ned, // trykker han sent op ad et hop, går det også hurtigt
      maal = u && 0.6 * smooth(0, 0.25, u) + (1 - 0.6) * u; // skien løfter sig først, når kroppen er et godt stykke ude. Det stykke tages hurtigt, så løftet derefter følger pinden
    const stort = !b && c.throwing && hop !== null ? smooth(0.55, 0.95, Math.abs(c.throwDir.x)) : 0; // et stort kast letter trykket, når han slipper kanten
    this.dw += (fart * fart * (maal * (1 - 0.5 * stort) - this.w) - 2 * fart * this.dw) * dt;
    this.w = clamp(this.w + this.dw * dt, 0, 1);
    this.s = smooth(0, 0.3, this.w);
    r.ende = this.s;
    if (!this.board) this.ren = Math.max(this.ren, this.s);
    r.glat = Math.max(this.s, this.ren);
    const w = this.w,
      fN = c.skiF.dot(c.n);
    this.d.copy(c.skiF).addScaledVector(c.n, -fN).normalize();
    this.#drej(dt, input);
    this.d.multiplyScalar(this.e);
    this.H += (clamp(_a.copy(r.com).sub(r.feet).dot(c.n) + 0.1, 0.5, 1.2) - this.H) * Math.min(1, 10 * dt);
    this.pitch = Math.asin(clamp(-fN * this.e, -1, 1));
    const ws = clamp(r.wb.dot(c.n), -T.hurtigst, T.hurtigst); // et kast får overkroppen op på det dobbelte et øjeblik, men det er ikke hele kroppen, der drejer så hurtigt
    this.wf = damp(this.wf, ws * ws, 8, dt);
    this.nr = damp(this.nr, clamp(_a.copy(c.n).sub(this.n0).dot(this.d) / dt, -3, 3), 12, dt);
    this.n0.copy(c.n);
    // Drejer han hurtigt rundt, trækker det selv kroppen ud, og mere jo længere ude den er. Derfor er det en andel: med et fast stykke blev han på bløde ski rettet helt op midt i en nose butter 360, og så slap skien sin spænding og kastede ham bagover.
    const rundt = 1 / (1 + T.sving[1] * this.wf);
    // Dobbelt tryk (i overgangen på et hop) bøjer skien lige så meget med mindre læn. Bakken, der drejer under ham, tager kroppen med den anden vej, så det regnes med på forhånd.
    // Snuden op ad et hop er undtagelsen: dér læner han sig næsten helt ud alligevel. Ellers retter han sig op i overgangen, og så synker halerne, lige før de skal ses.
    const op = !b && i === 1 && hop !== null,
      vr = Math.min(1, Math.abs(c.throwing ? c.throwDir.x : c.wind.x) * 1.2); // vrider eller kaster han, samler han sig mere om sin egen akse, ellers tumler han forover i spinnet
    this.x = Math.max(
      0,
      T.ud[i] * flex ** 0.2 * w * Math.max(1, this.last) ** (op ? lerp(-0.3, -0.8, vr) : -0.5) * rundt +
        this.ix -
        T.sving[0] * this.wf +
        (op ? 0 : T.bakke[i] * this.nr * this.s),
    );
    // Sender han et bræt af sted fra den bageste ende, rejser kroppen sig frem det sidste halve sekund før kanten, mens enden stadig presser. Ellers letter han liggende på ryggen og tumler.
    if (b && hop !== null) this.x *= lerp(1, 0.1, smooth(0.2, -0.2, this.d.dot(c.travel)) * smooth(0.6, 0.3, hop));
    this.#rail(dt, rl);
    this.th =
      Math.min(T.hoejst, T.haeld[i] * flex ** -0.35) *
      rundt *
      (op ? 1 - 0.45 * vr : 1) *
      DEG *
      clamp((w - LOEFT) / (1 - LOEFT), 0, 1);
    // På bræt er det benene, der vipper det, og mens han drejer rundt, ville reguleringen jagte drejningen.
    this.ia = b && !this.fri ? damp(this.ia, 0, 6, dt) : clamp(this.ia + (this.th - this.pitch) * 2 * dt, -0.2, 0.35);
    this.last += (clamp(c.load, 0.4, 2) - this.last) * Math.min(1, 3 * dt);
    return this;
  }

  /** Railets form: en kurve til siden, en bue nedad og skien på tværs. */
  #rail(dt, rl) {
    const c = this.c;
    let ku = 0,
      fald = 0;
    if (rl) {
      const { rail, s, v } = rl,
        m = s + 0.1 * Math.abs(v); // lidt forude
      langs(rail, m, _b);
      this.side.crossVectors(_b, c.n).normalize();
      langs(rail, m + 0.7, _b)
        .sub(langs(rail, m - 0.7, _a))
        .multiplyScalar((v * v) / (1.4 * c.tw.gravity)); // så meget skal railet skubbe ham rundt i buen, i forhold til tyngden
      ku = _b.dot(this.side);
      fald = -_b.dot(c.n);
    }
    // I en kurve læner han sig ind i den, så hjælpen er fri til at holde presset.
    this.kurve = damp(this.kurve, clamp(ku, -0.6, 0.6), 12, dt);
    // Falder railet væk foran ham (toppen af en regnbue), er der ingen vægt at presse snuden med, og så letter han presset.
    this.fald = damp(this.fald, clamp(fald, 0, 1), 12, dt);
    this.x *= smooth(0, 0.7, 1 - this.fald * smooth(-0.2, 0.2, this.d.dot(c.travel)));
    // På tværs af et rail kan skien kun bære dér, hvor railet er. Skiene skubbes, så railet kommer ind under den trykkede ende, og kroppen bliver over railet.
    this.tvaers = 0;
    if (!rl) {
      this.kryds = false;
      return;
    }
    const q = rl.dir,
      p = (this.d.x * -q.dz + this.d.z * q.dx) / Math.hypot(q.dx, q.dz);
    this.x = lerp(this.x, Math.min(this.x, 0.24 * this.w), Math.abs(p));
    this.tvaers = -p * this.x * this.s;
    if (Math.abs(p) > 0.7) this.kryds = true;
  }

  /** Et kast med højre pind, mens enden er trykket: kroppen kastes rundt på enden uden at hoppe. Et lille kast er en halv omgang, og et stort er en hel. Svarer nej, når det er et almindeligt kast. */
  kast(x, y) {
    const c = this.c,
      w = c.wind;
    if (this.spin) return true; // pinden er på vej hjem efter kastet
    if (this.s < 0.6 || !this.on || Math.abs(x) < Math.abs(y) || c.lip?.k.kind === 'kicker') return false;
    this.spin = { dir: -Math.sign(x), x0: w.x, stor: 0, gaaet: 0, t: 0 };
    c.throwT = 0;
    c.thrDur = 0.35;
    c.thrFrom = { tw: c.twist, fd: c.fold };
    w.x = c.rs.x;
    w.y = c.rs.y;
    c.windOk = 0;
    return true;
  }
  /** Kastet ud over en kant: `#fit` har fundet det. Hænger han ud over enden, ligger kroppen skråt i luften og drejer langsommere, så han tager lidt mere med. */
  skraat(kast) {
    kast.x *= lerp(1, this.T.kast[this.e > 0 ? 1 : 0], this.s);
    return kast;
  }
  /** Vægtstangen, når kanterne skubber fra i et kast. I en butter ligger trykket ude på enden, så den er længere. */
  get arm() {
    return 0.3 + 0.2 * this.s;
  }

  /** Drejningen på den trykkede ende. Farten falder, så skiene ender i køreretningen, frem eller baglæns. */
  #drej(dt, input) {
    const c = this.c,
      f = this.d, // skiens retning langs sneen
      g = this.s > 0.01 && this.f0.lengthSq() ? Math.atan2(_a.crossVectors(this.f0, f).dot(c.n), this.f0.dot(f)) : 0,
      q = this.spin,
      side = Math.abs(input.lean);
    this.f0.copy(f);
    let om = 0;
    if (q) {
      q.t += dt;
      q.gaaet += g * q.dir;
      if (q.t < 0.2) q.stor = Math.max(q.stor, Math.abs(input.tx - q.x0) / 2);
      const A = q.stor > 0.72 ? 2 * Math.PI : Math.PI,
        til = Math.atan2(_a.crossVectors(f, c.travel).dot(c.n), f.dot(c.travel)) * q.dir; // vejen til køreretningen, i drejningens retning
      let rest = A - q.gaaet;
      rest = til + Math.round((rest - til) / Math.PI) * Math.PI;
      if (rest < 0.1 || q.t > 2.5) this.spin = null;
      else om = q.dir * Math.min(A > 4 ? 7 : 5.5, Math.sqrt(2 * 14 * rest));
    } else if (this.on) om = -Math.sign(input.lean) * 2.6 * smooth(0.2, 1, side);
    this.om += clamp(om - this.om, -22 * dt, 22 * dt);
    this.fri = !q && Math.abs(om) < 0.02;
    const pind = !q && this.on ? smooth(0.25, 0.45, side) : 0; // lidt skæv pind er ikke et ønske om at dreje rundt
    this.dr = q ? 1 : damp(this.dr, pind, 10, dt);
    this.ro = damp(this.ro, pind, 10, dt);
  }
  /**
   * Skiernes ønskede drejning. På snuden sidder støtten foran, og så er skien som et indkøbsvogns-hjul, der skubbes baglæns: sidegnidningen drejer den skævt og trækker fødderne væk fra under kroppen.
   * Derfor styrer han ind under sig selv, som på en cykel: falder han til venstre, drejes skien lidt til venstre, og gnidningen trækker fødderne ind under ham igen.
   */
  yaw(yr, dt) {
    if (!this.s) return yr;
    const c = this.c,
      r = c.r;
    this.vs = damp(this.vs, _a.copy(r.vcom).sub(r.vfeet).dot(c.right) / this.H, 25, dt);
    const styr = clamp((this.d.dot(c.travel) < 0 ? 0.9 : 0.35) * (c.phiB + 0.3 * this.vs), -0.25, 0.25), // på den ende, der slæber efter, er skien retningsstabil, og så kan han styre hårdere uden at slingre
      lige = clamp(6 * (clamp(c.beta, -0.8, 0.8) - styr), -4, 4);
    return lerp(yr, lerp(lige, this.om, this.dr), this.s);
  }
  /** Så meget mere må skiene drejes, mens de kun rører med enden. */
  get greb() {
    return this.s && !this.c.onRail ? lerp(1, 1.6, this.s) : 1;
  }

  /** Skiens hældning set fra kroppen. På bræt er det benene, der vipper det, så dér lægges reguleringen oveni. */
  get skaev() {
    return this.th + (this.board ? this.ia : 0);
  }

  /** Kropsaksen, som balancen går efter: læn dig ud over den trykkede ende. */
  akse(a) {
    if (!this.w) return a;
    const { n, dc, onRail } = this.c;
    a.addScaledVector(this.d, this.x / this.H).addScaledVector(this.side, this.kurve * this.s);
    // Drejer han roligt rundt på enden, slæber skien på tværs. Så læner han sig ind i den kraft, sneen giver, ellers falder han udad. I et kast går det for hurtigt til, at det giver mening.
    const l = _b.crossVectors(this.d, n),
      kr = onRail ? 0 : clamp(dc.dot(l) / Math.max(0.3, dc.dot(n)), -0.4, 0.4);
    return a.addScaledVector(l, kr * 0.6 * this.ro * this.s).normalize();
  }
  /** Kroppens hældning til siden uden butterens læn, så kanter og styring ikke tager den for et sving. */
  uden(a) {
    if (this.w) a.addScaledVector(this.d, -a.dot(this.d) * this.s);
  }

  /** Tyngdepunktets plads over skien og benenes længde. */
  krop(P) {
    if (!this.w) return;
    const r = this.c.r,
      board = this.board,
      dx = -this.e * Math.sin(r.boardYaw),
      dz = -this.e * Math.cos(r.boardYaw),
      s = this.s,
      foer = P.comX * dx + P.comZ * dz,
      nu = lerp(foer, Math.tan(Math.atan(this.x / this.H) - this.skaev) * r.pose.com.y, s);
    P.comX += dx * (nu - foer);
    P.comZ += dz * (nu - foer);
    // Hoftens højde: på ski ligger skinnebenet mod støvlens skaft (tungen foran, spoileren bagtil), og låret når resten af vejen. På bræt må det bageste ben ikke strækkes helt ud.
    const S = r.pose,
      { shin, thigh } = r.sk,
      f = (this.e > 0 ? 27 : 5) * DEG;
    let y = 1;
    for (let i = 0; i < 2; i++) {
      const h = _b.copy(r.sk.off.hip[i]).applyQuaternion(S.rot[0]).add(S.P),
        k = (h.x - P.foot[i].p.x) * dx + (h.z - P.foot[i].p.z - (board ? 0 : 0.045)) * dz; // så langt ude over enden er hofteleddet, set fra anklen
      y = Math.min(
        y,
        (board
          ? Math.sqrt(Math.max(0.16, (0.95 * (shin + thigh)) ** 2 - k * k))
          : shin * Math.cos(f) + Math.sqrt(Math.max(0.01, thigh * thigh - (k - shin * Math.sin(f)) ** 2))) /
          (shin + thigh),
      );
    }
    P.ext = lerp(P.ext, Math.min(P.ext, y), s);
    P.maxFlex = lerp(P.maxFlex, 0.8, s);
  }
  /** Bækkenet i forhold til sneen: følger med ud over enden, men mindre end benene, så hofterne kommer først. På ski med vægten frem holdes ryggen rank, så det er hofterne og ikke hovedet, der er forrest. */
  hofte(P) {
    if (!this.w) return;
    const b = this.c.r.boardYaw;
    _ax.set(-this.e * Math.sin(b), 0, -this.e * Math.cos(b));
    _ax.set(_ax.z, 0, -_ax.x); // op x d: drejningen om den vipper op mod d
    P.pelvis.premultiply(qAxis(_ax, Math.atan(this.x / this.H) * (this.board ? 0.5 : this.e > 0 ? 0.1 : 0.4), _q));
    if (this.e > 0 && !this.board) P.spine.premultiply(qAxis(AX, 8 * DEG * this.s, _q));
  }
  /** Skien vipper under ham. Regn stillingen om til skiens egen ramme, så hofter og ryg bliver, hvor de skal være i verden. */
  ramme(P) {
    if (this.w) P.pelvis.premultiply(qAxis(_ax, -this.skaev, _q));
  }
  /** Balancen langs skien, når den ikke peger i køreretningen: tåtryk eller hæltryk efter kroppens egen hældning (radianer, + = tæerne op). */
  balance(a, wDes, foer) {
    if (!this.w || this.board) return foer;
    const r = this.c.r,
      l = _b.crossVectors(this.d, this.c.n).multiplyScalar(this.e), // skiens tværakse
      k = _a.copy(r.com).sub(r.feet).addScaledVector(this.c.skiN, 0.1).normalize(),
      e = k.cross(a).dot(l),
      dw = wDes.dot(l) - r.wb.dot(l);
    return lerp(foer, clamp(-(e * 0.75 + dw * 0.16), -0.24, 0.24), this.s);
  }
  /** Anklerne presser den trykkede ende ned: det moment, kroppens vægt kræver, når den hænger ud over enden. */
  ankel() {
    if (!this.w || this.board) return 0;
    const c = this.c,
      r = c.r,
      ud = _a.copy(r.com).sub(r.feet).dot(this.d),
      T = this.last * c.tw.gravity * (r.totalNow - 8) * Math.max(0, ud + 0.045 * this.e) * smooth(0, 0.25, this.w);
    return clamp(-this.e * (T / (2 * 900 * ANKEL * c.tw.muscle) + this.ia * smooth(0, 0.25, this.w)), -0.5, 0.5); // begge dele tones ud med trykket. Ellers slipper anklerne med et ryk, når butteren er slut
  }
  /** Stærkere og mere dæmpede ankler og ben. Ellers hopper han på skiens fjeder. */
  styrke(mult) {
    if (!this.w) return;
    const s = this.s;
    mult.ankle *= lerp(1, ANKEL, s);
    mult.ankleD = lerp(1, 8, s);
    mult.legD = lerp(mult.legD, 5, s);
    mult.legK = lerp(mult.legK, 1, s);
  }
  /** Hjælpens moment langs skien skal være nul i længden: det er skien og ikke hjælpen, der bærer ham. */
  maerk(alpha, dt) {
    if (!this.w) return;
    this.ix = clamp(this.ix + _a.crossVectors(this.c.n, this.d).normalize().dot(alpha) * 0.005 * dt, -0.15, 0.15);
  }
}
/** Railets retning ved s, jævnet mellem stykkerne. */
const langs = ({ seg }, s, ud) => {
  let i = 0;
  while (i < seg.length - 1 && s > seg[i].run + seg[i].l) i++;
  const q = seg[i],
    m = q.run + q.l / 2,
    p = seg[clamp(i + (s > m ? 1 : -1), 0, seg.length - 1)],
    t = p === q ? 0 : (s - m) / (p.run + p.l / 2 - m);
  return ud.set(lerp(q.dx, p.dx, t), lerp(q.dy, p.dy, t), lerp(q.dz, p.dz, t)).normalize();
};
const _a = V(),
  _b = V(),
  _ax = V(),
  _q = new Quaternion();
