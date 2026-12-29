import { DEG, clamp, lerp, smooth } from './math.js';

/**
 * Skulpteret sne. Hver form har sin egen højde langs en akse (`Y`, i meter over havet, ét tal pr. 5 cm) og skråner ned i siderne.
 * Aksen kan være lige eller en bue, så et bord kan krumme som en klo. Formerne lægges oven i bakken, og den højeste vinder.
 *
 *   bord     en sokkel med opkørsel, fladt stykke, knæk og landing
 *   laebe    et afsæt, der står op ad et bord. Flere side om side med hver sin højde giver en mur af afsæt
 *   kuppel   en rund bule
 */
export const DU = 0.05;
const K_VAEG = 0.22, // så skarpt møder en lodret væg jorden
  OP_P = 0.36; // så stor en del af opkørslen krummer opad. Resten krummer nedad, og mindre

/** Fælles mål for alle former: akse, bue, bredde og sider. */
function form(o, U, type) {
  const y = (o.yaw || 0) * DEG;
  return {
    o,
    type,
    x0: o.x,
    s0: o.s,
    yaw: y,
    c: Math.cos(y),
    n: Math.sin(y),
    R: o.bue ? 100 / (o.bue * DEG) : 0, // `bue`: så mange grader drejer aksen til højre på 100 m
    U,
    // venstre og højre kant, i starten og ved knækket. `va` og `vb` giver et udsnit af bredden, så et afsæt kan få sin egen slids midt i et bord
    a0: o.va ?? -(o.w ?? 10) / 2,
    a1: o.va2 ?? o.va ?? -(o.w2 ?? o.w ?? 10) / 2,
    b0: o.vb ?? (o.w ?? 10) / 2,
    b1: o.vb2 ?? o.vb ?? (o.w2 ?? o.w ?? 10) / 2,
    ta: U, // så langt fremme er bredden nået fra den ene til den anden
    vl: o.vaegV ?? o.vaeg ?? 1.1, // sidernes stejlhed: 0,6 = blød skråning, 5 = lodret snit
    vr: o.vaegH ?? o.vaeg ?? 1.1,
    er: o.kant ?? 0.3, // så rund er kanten øverst på siden
    slut: o.slut ?? 0.42, // så stejl er siden nederst på landingen
    k: o.blod ?? 2.2, // så blødt går formen over i bakken i for- og bagkant
  };
}

/** Er (x, s) på formen? Giver u langs aksen og v på tværs (+ = højre), og husker retningen dér. */
export function plads(F, x, s) {
  if (!F.R) {
    const dx = x - F.x0,
      ds = s - F.s0;
    F._s = F.n;
    F._c = F.c;
    F._m = 1;
    F._u = dx * F.n + ds * F.c;
    F._v = dx * F.c - ds * F.n;
    return;
  }
  const R = F.R,
    qx = x - (F.x0 + F.c * R),
    qs = s - (F.s0 - F.n * R),
    d = Math.hypot(qx, qs) || 1e-6,
    a = R > 0 ? Math.atan2(qs, -qx) : Math.atan2(-qs, qx);
  let da = a - F.yaw;
  if (da > Math.PI) da -= 2 * Math.PI;
  else if (da < -Math.PI) da += 2 * Math.PI;
  F._s = Math.sin(a);
  F._c = Math.cos(a);
  F._u = da * R;
  F._v = R > 0 ? R - d : d + R;
  F._m = Math.abs(R) / d; // en meter i yderbanen er mindre end en meter langs midten
}
/** Det modsatte: stedet (x, s) for u og v. */
export function sted(F, u, v) {
  if (!F.R) return [F.x0 + F.n * u + F.c * v, F.s0 + F.c * u - F.n * v];
  const a = F.yaw + u / F.R;
  return [F.x0 + F.c * F.R - Math.cos(a) * (F.R - v), F.s0 - F.n * F.R + Math.sin(a) * (F.R - v)];
}
/** Venstre og højre kant ved u. */
export const kantV = (F, u) => (F.a0 === F.a1 ? F.a0 : lerp(F.a0, F.a1, smooth(0, F.ta, u))),
  kantH = (F, u) => (F.b0 === F.b1 ? F.b0 : lerp(F.b0, F.b1, smooth(0, F.ta, u)));

/** Formens højde i (x, s), eller -1e9 udenfor. Sætter `_gx`, `_gs` (hældning) og `_e` (afstand ud over kanten). */
export function hoejde(F, x, s) {
  if (x < F.xmin || x > F.xmax || s < F.smin || s > F.smax) return -1e9;
  if (F.type === 'kuppel') return kuppelHoejde(F, x, s);
  plads(F, x, s);
  const u = F._u;
  if (u < 0 || u > F.U) return -1e9;
  const f = u / DU,
    i = Math.min(Math.floor(f), F.Y.length - 2),
    a = F.Y[i],
    b = F.Y[i + 1],
    v = F._v,
    va = kantV(F, u),
    vb = kantH(F, u),
    ven = va - v > v - vb,
    e = ven ? va - v : v - vb;
  let y = a + (b - a) * (f - i),
    gu = ((b - a) / DU) * F._m,
    gv = 0;
  if (e > 0) {
    // ned ad landingen breder siden sig ud og bliver blødere, så man kan køre ud over den dér
    const t = smooth(F.kn - 2, F.kn + 26, u),
      sd = lerp(ven ? F.vl : F.vr, F.slut, t),
      er = lerp(F.er, 2.5, t),
      q = e + er,
      ge = (sd * (e * e + 2 * e * er)) / (q * q);
    y -= (sd * e * e) / q;
    gv = ven ? ge : -ge;
    if (t > 0 && t < 1) {
      // siden ændrer sig også langs landingen
      const r = (u - F.kn + 2) / 28,
        dt = (6 * r * (1 - r)) / 28;
      gu -= (((F.slut - (ven ? F.vl : F.vr)) * dt * e * e) / q - (sd * e * e * (2.5 - F.er) * dt) / (q * q)) * F._m;
    }
    if (ven ? F.a0 !== F.a1 : F.b0 !== F.b1)
      gu += ge * (ven ? kantV(F, u - 0.1) - kantV(F, u + 0.1) : kantH(F, u + 0.1) - kantH(F, u - 0.1)) * 5 * F._m;
  }
  if (u < F.op) {
    const l = F.op - F.op0,
      t = Math.max(0, u - F.op0) / l;
    // forneden må den gerne trykke, men foroven skal den slippe ham blødt, ellers letter han og kan ikke gøre klar til knækket
    F._w = t < OP_P ? (t * t) / OP_P : 1 - ((1 - t) * (1 - t)) / (1 - OP_P);
    F._dw = ((t < OP_P ? (2 * t) / OP_P : (2 * (1 - t)) / (1 - OP_P)) / l) * F._m;
  } else F._w = 1;
  F._e = e;
  F._sv = ven ? -1 : 1; // hvilken side er han ude over?
  F._gx = gu * F._s + gv * F._c;
  F._gs = gu * F._c - gv * F._s;
  return y;
}
function kuppelHoejde(F, x, s) {
  const dx = x - F.x0,
    ds = s - F.s0,
    d = Math.hypot(dx, ds) || 1e-6;
  if (d > F.r + 0.6) return -1e9;
  // en kugleskal, der er skåret fladere mod toppen, så man kan køre hen over den
  const t = Math.min(0.995, d / F.r),
    q = Math.sqrt(1 - t * t),
    y = F.yb + F.h * q,
    g = (-F.h * t) / (F.r * Math.max(q, 0.13));
  F._e = 0;
  F._w = 1;
  F._u = 9; // midt på: ingen opkørsel
  F._gx = (g * dx) / d;
  F._gs = (g * ds) / d;
  return y;
}

/** Den mindste kasse, der rummer formen med sider og blød overgang. */
function kasse(F, extra) {
  F.xmin = F.smin = 1e9;
  F.xmax = F.smax = -1e9;
  const a = Math.min(F.a0, F.a1) - extra,
    b = Math.max(F.b0, F.b1) + extra;
  for (let i = 0; i <= 40; i++)
    for (const v of [a, (a + b) / 2, b]) {
      const [x, s] = sted(F, (F.U * i) / 40, v);
      F.xmin = Math.min(F.xmin, x);
      F.xmax = Math.max(F.xmax, x);
      F.smin = Math.min(F.smin, s);
      F.smax = Math.max(F.smax, s);
    }
}

/**
 * Et bord. o: { x, s (hvor opkørslen begynder), yaw, w, w2, op (opkørslens længde), top (det flade stykke), h (højde over bakken),
 *   h måles ved knækket, deck (grader ned), land (grader), landLen, knaek (så langt er knækket om at dreje), bue, vaeg, vaegV, vaegH, kant, blod, va, vb, op0 }
 * grund(x, s) er bakken uden former.
 */
export function bygBord(o, grund) {
  const op = o.op ?? 8,
    top = o.top ?? 12,
    K = o.knaek ?? 3.2,
    U = op + top + 190, // rigeligt. Landingen skæres til dér, hvor den når ned til bakken
    F = form(o, U, 'bord'),
    at = (u) => grund(...sted(F, u, 0)),
    n = Math.ceil(U / DU),
    Y = (F.Y = new Float32Array(n + 1)),
    d = Math.tan((o.deck ?? 5) * DEG),
    l = Math.tan((o.land ?? 33) * DEG),
    kn = op + top,
    yk = at(kn) + (o.h ?? 4); // højden ved knækket. Borde med samme knæk, højde og hældning ligger derfor i samme plan, og så kan de sættes sammen uden kant
  // Knækket er en bue, der begynder K/2 før og slutter K/2 efter. Hældningen vokser jævnt, så trykket på benene falder jævnt.
  let y = yk + d * kn;
  for (let i = 0; i <= n; i++) {
    const u = i * DU;
    if (i) y -= lerp(d, l, clamp((u - DU / 2 - kn + K / 2) / K, 0, 1)) * DU;
    Y[i] = y;
  }
  F.op = op;
  F.op0 = o.op0 ?? 0; // opkørslen kan begynde senere, fx lige bag et afsæt
  F.kn = kn;
  F.ta = kn + 25;
  F.top = top;
  F.land = l;
  F.landLen = o.landLen ?? 30; // så meget af landingen er beregnet til at lande på
  F.midt = (kantV(F, kn) + kantH(F, kn)) / 2;
  F.halfL = (kantH(F, kn) - kantV(F, kn)) / 2;
  // landingen slutter, hvor den når ned til bakken
  let end = -1;
  for (let i = Math.ceil((kn + 4) / DU); i <= n; i++)
    if (Y[i] < at(i * DU) - F.k) {
      end = i;
      break;
    }
  if (end < 0) throw new Error(`Landingen fra bordet ved x ${o.x} s ${o.s} når aldrig ned til bakken`);
  F.U = Math.min(U, end * DU);
  F.Y = Y.subarray(0, Math.min(n, end) + 1);
  let hoejst = 0;
  for (let i = Math.floor(op / DU / 2); i < F.Y.length; i += 8) hoejst = Math.max(hoejst, F.Y[i] - at(i * DU));
  F.rel = hoejst;
  F.ud = hoejst / Math.min(1.1, F.vl, F.vr, F.slut * 2.6) + 5; // så langt når siderne ud
  kasse(F, F.ud);
  return F;
}

/**
 * Et afsæt. o: { x, s (kantens sted), yaw, w, vinkel, over (så højt er kanten over det, der ligger bag den), lige, vaeg, kant, navn }
 * Afsættet har forrang i hele sin bredde: er det lavere end bordet, er det skåret ned i det, og er det højere, står det op ad det.
 * Radius findes, så kanten ender præcis i den ønskede højde. bakke(x, s) er bakken uden former, og grund(x, s) er bakken med borde.
 */
export function bygLaebe(o, bakke, grund, gruppe) {
  const th = (o.vinkel ?? 26) * DEG,
    lige = o.lige ?? 2.4,
    y = (o.yaw || 0) * DEG,
    nx = Math.sin(y),
    ns = Math.cos(y),
    paa = (u) => bakke(o.x + nx * u, o.s + ns * u), // u = 0 i kanten, minus er opad
    lipY = grund(o.x + nx * 0.4, o.s + ns * 0.4) + (o.over ?? 0.6);
  // Krumningen vokser blødt ind, holder, og slipper blødt før det lige stykke, så han ikke får et slag i overgangen.
  const E1 = 0.42,
    E2 = 0.14,
    area = 1 - E1 / 2 - E2 / 2,
    del = (t) => {
      const q = 1 - t;
      return clamp((t < E1 ? (t * t) / (2 * E1) : t < 1 - E2 ? t - E1 / 2 : area - (q * q) / (2 * E2)) / area, 0, 1);
    },
    // højden langs et afsæt, der begynder L før kanten
    prof = (L) => {
      const a0 = Math.atan((paa(-L + 0.4) - paa(-L - 0.4)) / 0.8),
        Lt = Math.max(1, L - lige),
        n = Math.ceil(L / DU),
        Y = new Float32Array(n + 1);
      let h = paa(-L);
      Y[0] = h;
      for (let i = 1; i <= n; i++) {
        const u = ((i - 0.5) * L) / n;
        h += (Math.tan(u >= Lt ? th : lerp(a0, th, del(u / Lt))) * L) / n;
        Y[i] = h;
      }
      return Y;
    },
    slut = (L) => {
      const Y = prof(L);
      return Y[Y.length - 1];
    };
  // jo længere afsættet er, jo højere når det. Tag det korteste, der når derop. Et længere kunne begynde helt oppe på landingen fra det forrige hop
  let a = 5,
    b = 5;
  while (b < 60 && slut(b) < lipY) ((a = b), (b += 1));
  if (b >= 60)
    throw new Error(
      `Afsættet ved x ${o.x} s ${o.s} kan ikke nå ${(lipY - paa(-1)).toFixed(1)} m op: der er for lidt plads foran det`,
    );
  for (let i = 0; i < 30; i++) {
    const m = (a + b) / 2;
    if (slut(m) < lipY) a = m;
    else b = m;
  }
  const Lk = (a + b) / 2,
    K = prof(Lk);
  // Begynder bordets opkørsel før afsættet, er banen skåret ned i den hele vejen fra dens begyndelse
  let L = Lk;
  const gr0 = gruppe(o.x + nx * 0.4, o.s + ns * 0.4),
    rejst = (u) => (gruppe(o.x + nx * u, o.s + ns * u) === gr0 ? grund(o.x + nx * u, o.s + ns * u) - paa(u) : 0); // landingen fra det forrige hop er ikke dets eget bord og skal være hel
  while (L < 90 && rejst(-L) > 0.01) L += 0.5;
  const F = form({ ...o, x: o.x - nx * L, s: o.s - ns * L, vaeg: o.vaeg ?? 5, kant: o.kant ?? 0.16 }, L, 'laebe'),
    m = Math.ceil(L / DU);
  F.o = o;
  F.Y = new Float32Array(m + 1);
  for (let i = 0; i <= m; i++) {
    const u = Math.min(L, i * DU) - (L - Lk);
    if (u < 0) F.Y[i] = paa(u - Lk);
    else {
      const f = (u / Lk) * (K.length - 1),
        j = Math.min(K.length - 2, Math.floor(f));
      F.Y[i] = K[j] + (K[j + 1] - K[j]) * (f - j);
    }
  }
  F.L = L;
  F.Lk = Lk; // den del, der krummer
  F.op = F.op0 = 0;
  F.lipY = F.Y[m];
  F.lipRel = Math.max(0.3, F.lipY - paa(0)); // kanten over bakken lige under den
  F.rejst = F.lipY - paa(-Lk); // og over stedet, hvor afsættet begynder at krumme
  F.ud = Math.max(F.lipRel / Math.min(F.vl, F.vr) + 2.5, SKRAENT + 0.1);
  kasse(F, F.ud);
  return F;
}

/**
 * Lægger afsættene i `L` ned i jorden (højde h, hældning gx, gs). Skriver resultatet i `ud`: h, gx, gs, k (afsættet under én) og ramp.
 * Inde på et afsæt gælder dets egen højde. Ved siden af går siden enten ned fra kanten eller op ad den skrænt, det er skåret ned i.
 * `ud.gr` er det bord, man står på. Et afsæt skærer kun i sit eget bord.
 */
export function laegLaeber(L, x, s, ud) {
  let top = -1e9,
    tk = null,
    tx = 0,
    ts = 0,
    naer = 1e9,
    nk = null,
    ny = 0,
    ngu = 0,
    nv = 0;
  for (let i = 0; i < L.length; i++) {
    const F = L[i];
    if (x < F.xmin || x > F.xmax || s < F.smin || s > F.smax) continue;
    plads(F, x, s);
    const u = F._u;
    if (u < 0 || u > F.U) continue;
    const v = F._v,
      e = Math.max(F.a0 - v, v - F.b0);
    if (e > F.ud) continue;
    const f = u / DU,
      j = Math.min(Math.floor(f), F.Y.length - 2),
      gu = (F.Y[j + 1] - F.Y[j]) / DU,
      Y = F.Y[j] + (F.Y[j + 1] - F.Y[j]) * (f - j);
    let y = Y,
      gv = 0;
    if (e > 0) {
      // to afsæt ved siden af hinanden flyder sammen forneden og skilles først ad op mod kanten
      const t = smooth(0.3, 0.92, (u - F.L + F.Lk) / F.Lk),
        sd = lerp(0.55, v < 0 ? F.vl : F.vr, t),
        er = lerp(1.6, F.er, t),
        q = e + er;
      y -= (sd * e * e) / q;
      gv = ((-sd * (e * e + 2 * e * er)) / (q * q)) * Math.sign(v);
    }
    if (y > top) {
      top = y;
      tk = F;
      tx = gu * F.n + gv * F.c;
      ts = gu * F.c - gv * F.n;
    }
    if (e < naer) {
      naer = e;
      nk = F;
      ny = Y;
      ngu = gu;
      nv = v;
    }
  }
  if (!nk) return;
  if (naer <= 0) {
    ud.h = top;
    ud.gx = tx;
    ud.gs = ts;
    ud.k = nk;
    ud.ramp = true;
  } else if (ud.h > ny && ud.gr === nk.gr) {
    // Skrænten op til bordet ved siden af: en blød S-kurve med samme bredde hele vejen op. Så er der ingen kant på skrå, man kan komme til at flyve ud over.
    if (naer < SKRAENT) {
      const t = naer / SKRAENT,
        S = t * t * (3 - 2 * t),
        D = ud.h - ny,
        c = ny + D * S,
        g = ((D * 6 * t * (1 - t)) / SKRAENT) * Math.sign(nv);
      if (c > top) {
        ud.h = c;
        ud.gx = lerp(ngu * nk.n, ud.gx, S) + g * nk.c;
        ud.gs = lerp(ngu * nk.c, ud.gs, S) - g * nk.n;
      } else {
        ud.h = top;
        ud.gx = tx;
        ud.gs = ts;
      }
    }
  } else if (top > ud.h) {
    ud.h = top;
    ud.gx = tx;
    ud.gs = ts;
    ud.k = tk;
    ud.ramp = true;
  }
}
/** Så bred er skrænten fra en bane op til bordet ved siden af, i meter. */
export const SKRAENT = 7;

/** Hvor langt er (x, s) fra afsættets bane, og hvor højt er afsættet dér? null uden for det. */
export function afstand(F, x, s) {
  if (x < F.xmin || x > F.xmax || s < F.smin || s > F.smax) return null;
  plads(F, x, s);
  const u = F._u;
  if (u < 0 || u > F.U) return null;
  const f = u / DU,
    j = Math.min(Math.floor(f), F.Y.length - 2);
  _a.e = Math.max(F.a0 - F._v, F._v - F.b0);
  _a.y = F.Y[j] + (F.Y[j + 1] - F.Y[j]) * (f - j);
  return _a;
}
const _a = { e: 0, y: 0 };
/** Afsættets side i afstanden e fra kanten: så meget falder den. t = 0 forneden, 1 ved kanten. */
export function side(F, u, e, hoejre) {
  const t = smooth(0.3, 0.92, (u - F.L + F.Lk) / F.Lk),
    sd = lerp(0.55, hoejre ? F.vr : F.vl, t),
    er = lerp(1.6, F.er, t);
  return [(sd * e * e) / (e + er), (sd * (e * e + 2 * e * er)) / ((e + er) * (e + er))];
}

/** En kuppel. o: { x, s, r, h } */
export function bygKuppel(o, grund) {
  const F = form(o, 1, 'kuppel');
  F.op = F.op0 = 0;
  F.r = o.r ?? 4.5;
  F.h = o.h ?? 3;
  F.yb = grund(o.x, o.s - F.r * 0.5) - 0.5;
  F.k = o.blod ?? 1.2;
  F.xmin = o.x - F.r - 1.5;
  F.xmax = o.x + F.r + 1.5;
  F.smin = o.s - F.r - 1.5;
  F.smax = o.s + F.r + 1.5;
  return F;
}

/**
 * Den højeste form i en gruppe af former, der hører sammen (fx et bord i flere stykker). De ligger i samme plan og må derfor ikke blandes med hinanden, kun med bakken.
 * h er jorden under dem. Giver højden, og `gruppe.bedst` er vinderen.
 */
export function hoejest(G, x, s, h) {
  let best = -1e9;
  G.bedst = null;
  for (let i = 0; i < G.length; i++) {
    const F = G[i];
    let y = hoejde(F, x, s);
    if (y < h - 4 || F._w <= 0) continue;
    F._y = y;
    if (F._w < 1) y = h + (y - h) * F._w; // opkørslen begynder altid præcis i jordens egen højde
    if (y > best) {
      best = y;
      G.bedst = F;
    }
  }
  return best;
}

/**
 * Lægger formen oven på jordhøjden h. Sætter `_a` = formens andel af hældningen (0-1).
 * Landingen går blødt over i bakken, og siderne møder den blødt eller skarpt, alt efter hvor stejle de er.
 */
export function laeg(F, h, y) {
  let k = F.k;
  if (F.type === 'bord') k *= smooth(F.kn, F.kn + 6, F._u);
  let dk = 0; // så meget ændrer overgangen sig pr. meter ud over kanten
  if (F._e > 0) {
    // nede ad landingen snævrer den langsomt ind, så der ikke bliver en lille ryg langs kanten
    const W = F.type === 'bord' ? 0.7 + 5.3 * smooth(F.kn, F.kn + 12, F._u) : 0.7,
      t = Math.min(1, F._e / W),
      k1 = F.vl > 2 || F.vr > 2 ? K_VAEG : 1.1;
    dk = ((k1 - k) * 6 * t * (1 - t)) / W;
    k = lerp(k, k1, t * t * (3 - 2 * t));
  }
  if (F._u - F.op0 < 3) k *= Math.max(0, F._u - F.op0) / 3;
  const d = y - h;
  F._kv = 0;
  if (d >= k || k < 1e-3) {
    F._a = d > 0 ? 1 : 0;
    return d > 0 ? y : h;
  }
  if (d <= -k) {
    F._a = 0;
    return h;
  }
  const q = (k - Math.abs(d)) / k;
  F._a = d > 0 ? 1 - q / 2 : q / 2;
  if (dk) F._kv = dk * ((q * q) / 4 + (q * Math.abs(d)) / (2 * k)) * F._sv;
  return Math.max(h, y) + q * q * k * 0.25;
}
