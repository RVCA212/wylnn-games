import { Quaternion, Vector3 } from 'three';
import { AX, AY, AZ, DEG, clamp } from './math.js';
import { PoseSolver, solveLimb } from './pose.js';

/**
 * Finder den kropsstilling, hvor en hånd kan nå et bestemt sted på skien, ud fra kroppens mål og ledgrænser.
 * Ingen gemte stillinger: et nyt greb, en anden krop eller en anden ski giver sin egen løsning.
 * Løses som mindste kvadraters metode (Levenberg-Marquardt) over 11 tal.
 */
//            navn    udgang skala  min    max   (vinkler i grader, positive mod den hånd, der griber)
const PAR = [
  ['ext', 0.42, 0.11, 0.29, 0.93], // benlængde
  ['cx', 0, 0.09, -0.3, 0.3], // tyngdepunkt i forhold til fødderne
  ['cz', 0, 0.12, -0.5, 0.5],
  ['pp', 34, 30, -105, 100], // bækken: frem, side, vrid
  ['pr', 0, 15, -48, 48],
  ['py', 0, 20, -45, 45],
  ['sp', 30, 20, -28, 78], // ryg: frem, side, vrid
  ['ss', 0, 16, -46, 46],
  ['st', 0, 22, -66, 66],
  ['lift', 0, 0.06, -0.01, 0.2], // den grebne ski løftes mod hånden
  ['tilt', 0, 13, -32, 32], // og vippes
  ['hx', 0.56, 0.22, -0.2, 0.66], // den frie hånd i brystets ramme: udad, op, bagud
  ['hy', 0.27, 0.24, -0.5, 0.66],
  ['hz', 0.02, 0.24, -0.55, 0.55],
];
const N = PAR.length,
  _q = new Quaternion(),
  _q2 = new Quaternion(),
  _v = new Vector3(),
  _w = new Vector3(),
  _g = new Vector3(),
  _g0 = new Vector3(),
  // hvor meget hvert ønske vejer: balance om aksen, støt akse, samlet eller strakt, og at hånden når frem
  KB = 6,
  KS = 12,
  KI = 8,
  KR = 60;

/** De akser, en krop kan rotere om i luften. 0 = næsten ingen rotation. x = på tværs af rytteren, y = langs kroppen, z = ud af brystet. */
const h2 = Math.SQRT1_2;
export const AKSER = [
  null,
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
  [h2, h2, 0],
  [h2, -h2, 0],
  [0, h2, h2],
  [0, h2, -h2],
  [h2, 0, h2],
  [h2, 0, -h2],
].map((a) => a && new Vector3(...a));

/** Hele kroppens inerti om tyngdepunktet i en stilling: hver del regnes som en stang, og skiene følger fødderne. I = [xx, yy, zz, xy, xz, yz]. */
const LEN = (sk) => [
  0.17,
  0.18,
  0.27,
  0.22,
  sk.upper,
  sk.fore + 0.06,
  sk.upper,
  sk.fore + 0.06,
  sk.thigh,
  sk.shin,
  0.2,
  sk.thigh,
  sk.shin,
  0.2,
];
export function inerti(rider, S, p, I) {
  const m = S.sk.mass,
    l = (rider.delLen ??= LEN(S.sk)),
    board = rider.gear === 'board',
    ms = rider.shape.mass,
    ls = rider.shape.length,
    D = [];
  for (let i = 0; i < 14; i++) D.push([m[i], S.pos[i], _a.set(0, 1, 0).applyQuaternion(S.rot[i]).toArray(), l[i]]);
  if (board) D.push([ms * 1.1, p.foot[0].p.clone().add(p.foot[1].p).multiplyScalar(0.5), [1, 0, 0], ls]);
  else for (const f of p.foot) D.push([ms * 1.05, f.p, _a.set(0, 0, 1).applyQuaternion(f.q).toArray(), ls]);
  let M = 0,
    cx = 0,
    cy = 0,
    cz = 0;
  for (const [k, q] of D) {
    M += k;
    cx += k * q.x;
    cy += k * q.y;
    cz += k * q.z;
  }
  cx /= M;
  cy /= M;
  cz /= M;
  I.fill(0);
  for (const [k, q, a, len] of D) {
    const x = q.x - cx,
      y = q.y - cy,
      z = q.z - cz,
      s = (k * (len * len + 0.05)) / 12;
    I[0] += k * (y * y + z * z) + s * (1 - a[0] * a[0] + 0.1);
    I[1] += k * (x * x + z * z) + s * (1 - a[1] * a[1] + 0.1);
    I[2] += k * (x * x + y * y) + s * (1 - a[2] * a[2] + 0.1);
    I[3] -= k * x * y + s * a[0] * a[1];
    I[4] -= k * x * z + s * a[0] * a[2];
    I[5] -= k * y * z + s * a[1] * a[2];
  }
  return I;
}
const _I = new Float64Array(6),
  _a = new Vector3();
/** Hvor langt er kroppen fra at være i balance om aksen u? [skævhed x, y, z, hvor meget en anden akse er tungere]. Alt i forhold til inertien om u. */
export function skaev(rider, S, p, u, out) {
  const I = inerti(rider, S, p, _I),
    x = I[0] * u.x + I[3] * u.y + I[4] * u.z,
    y = I[3] * u.x + I[1] * u.y + I[5] * u.z,
    z = I[4] * u.x + I[5] * u.y + I[2] * u.z,
    k = x * u.x + y * u.y + z * u.z,
    tr = I[0] + I[1] + I[2];
  out[0] = (x - k * u.x) / k;
  out[1] = (y - k * u.y) / k;
  out[2] = (z - k * u.z) / k;
  // de to andre hovedakser: summen er resten af sporet, og forskellen findes af kvadraterne i planet på tværs af u
  const sum = tr - k,
    n = I[0] * I[0] + I[1] * I[1] + I[2] * I[2] + 2 * (I[3] * I[3] + I[4] * I[4] + I[5] * I[5]),
    sq = n - 2 * (x * x + y * y + z * z) + k * k; // sum af kvadrater i planet
  // En krop roterer støt om sin tungeste og sin letteste akse, men vælter ud af den midterste. Straf derfor kun det at ligge midt imellem.
  const df = Math.sqrt(Math.max(0, 2 * sq - sum * sum));
  out[3] = Math.max(0, Math.min((sum + df) / 2 / k - 0.97, 1.03 - (sum - df) / 2 / k));
  out.I = k;
  return out;
}

/** Skriver stillingen x ind i et p-objekt til PoseSolver. */
export function writeGrab(rider, x, hand, si, p, G) {
  const sg = hand ? 1 : -1,
    board = rider.gear === 'board',
    fl = rider.footLocal;
  p.ext = x[0];
  p.comX = x[1] * sg;
  p.comZ = x[2];
  p.pelvis
    .setFromAxisAngle(AX, -x[3] * DEG)
    .premultiply(_q.setFromAxisAngle(AZ, -sg * x[4] * DEG))
    .multiply(_q.setFromAxisAngle(AY, sg * x[5] * DEG));
  p.spine
    .setFromAxisAngle(AX, -x[6] * DEG)
    .premultiply(_q.setFromAxisAngle(AZ, -sg * x[7] * DEG))
    .multiply(_q.setFromAxisAngle(AY, sg * x[8] * DEG));
  const spread = G.spread ?? 0;
  for (let i = 0; i < 2; i++) {
    const f = p.foot[i],
      s = i ? 1 : -1;
    f.p.set(fl[i].x, 0, 0);
    f.q.setFromAxisAngle(AY, fl[i].yaw);
    if (board) continue;
    if (spread > 0) {
      f.p.x += s * spread * 0.2;
      f.q.multiply(_q.setFromAxisAngle(AY, -s * spread * 0.2));
    } else if (spread < 0) {
      // krydsede ski: den ene over den anden
      f.p.x += s * spread * 0.12;
      f.p.z += (i === si ? -1 : 1) * -spread * 0.1;
      f.q.multiply(_q.setFromAxisAngle(AY, s * -spread * 0.32));
    }
    if (i === si) {
      f.p.y += x[9];
      f.q.multiply(_q.setFromAxisAngle(AX, x[10] * DEG));
    }
  }
  return p;
}

/** Punktet på skien i fodrammen for en given stilling. */
export function grabPoint(rider, p, si, along, side, out) {
  const L = rider.shape.length;
  out.set(side * rider.halfWidth(-along * L * 0.5), 0.016, -along * L * 0.5);
  if (rider.gear === 'board') return out.applyQuaternion(_q.setFromAxisAngle(AY, rider.boardYaw));
  return out.applyQuaternion(p.foot[si].q).add(p.foot[si].p);
}

export function solveGrab(rider, G, hand, si, side, akse = null, Im = 0, start = null) {
  const sk = rider.sk,
    S = new PoseSolver(sk),
    board = rider.gear === 'board',
    arm = (sk.upper + sk.grip) * 0.9,
    arch = G.arch ?? 0,
    p = {
      pelvis: new Quaternion(),
      spine: new Quaternion(),
      head: new Quaternion(),
      hand: [new Vector3(-0.3, -0.3, -0.2), new Vector3(0.3, -0.3, -0.2)],
      pole: [new Vector3(-0.5, -0.3, 0.8), new Vector3(0.5, -0.3, 0.8)],
      foot: [
        { p: new Vector3(), q: new Quaternion() },
        { p: new Vector3(), q: new Quaternion() },
      ],
      maxFlex: 9,
    },
    pref = PAR.map((a) => a[1]);
  pref[0] = 0.62 - 0.26 * (G.tuck ?? 0.9);
  pref[3] = arch ? 30 - 95 * arch : 34 + (G.pitch ?? 0) * 0.6;
  pref[6] = arch ? 24 - 42 * arch : 30;
  pref[10] = board ? 0 : (G.pitch ?? 0) * 0.5;
  // Tweak: det, spilleren beder om, vejer tungere end resten
  const tx = G.tx ?? 0,
    ty = G.ty ?? 0,
    vgt = new Float64Array(N).fill(1);
  if (tx) {
    const s = hand ? 1 : -1;
    pref[5] -= 28 * tx * s;
    pref[8] += 48 * tx * s;
    vgt[5] = vgt[8] = 2.6;
  }
  if (ty) {
    pref[0] += 0.1;
    vgt[0] = 1.6;
    if (board) {
      const n = (rider.boardYaw > 0 ? -1 : 1) * (hand ? 1 : -1); // brættets næse i grebets retning
      pref[1] -= 0.15 * ty * n;
      pref[4] -= 20 * ty * n;
      vgt[1] = vgt[4] = 2.6;
    } else {
      pref[10] += 24 * ty;
      pref[3] += 12 * ty;
      vgt[10] = vgt[3] = 2.4;
    }
  }
  const nR = 1 + N + 12 + 6,
    bal = [0, 0, 0, 0],
    fri = 1 - hand,
    res = new Float64Array(nR),
    evalR = (x, out) => {
      writeGrab(rider, x, hand, si, p, G);
      p.hand[fri].set((fri ? 1 : -1) * x[11], x[12], x[13]);
      S.P.set(p.comX, 0.5, p.comZ); // samme udgangspunkt hver gang, ellers bliver hældningerne støj
      S.rise = 0;
      S.solve(p, 7);
      _v.copy(sk.off.shoulder[hand]).applyQuaternion(S.rot[2]).add(S.pos[2]);
      grabPoint(rider, p, si, G.along, side, _g);
      _g0.copy(_g);
      const D = _v.distanceTo(_g);
      let k = 0;
      out[k++] = KR * Math.max(0, D - arm);
      for (let i = 0; i < N; i++) out[k++] = ((x[i] - pref[i]) / PAR[i][2] / 2.4) * vgt[i];
      for (let i = 0; i < 2; i++) {
        const l = 8 + i * 3;
        // ankel: skaftet kan kun hælde så meget
        _q.copy(S.rot[l + 2])
          .conjugate()
          .multiply(S.rot[l + 1]);
        _w.set(0, 1, 0).applyQuaternion(_q);
        const af = Math.atan2(-_w.z, _w.y) / DEG,
          al = Math.atan2(_w.x, _w.y) / DEG;
        out[k++] = 0.12 * (Math.max(0, af - (board ? 36 : 29)) - Math.max(0, (board ? -16 : -5) - af));
        out[k++] = 0.12 * (Math.max(0, al - (board ? 22 : 8)) - Math.max(0, -(board ? 22 : 8) - al));
        // hofte
        _q2.copy(S.rot[0]).conjugate().multiply(S.rot[l]);
        _w.set(0, -1, 0).applyQuaternion(_q2);
        const hf = Math.atan2(-_w.z, -_w.y) / DEG,
          ha = Math.asin(clamp(_w.x, -1, 1)) / DEG;
        out[k++] = 0.1 * (Math.max(0, hf - 122) - Math.max(0, -22 - hf));
        out[k++] = 0.1 * (Math.max(0, ha - 42) - Math.max(0, -42 - ha));
        // knæ: afstand mellem hofte og ankel skal kunne lade sig gøre
        _w.copy(sk.off.hip[i]).applyQuaternion(S.rot[0]).add(S.pos[0]);
        _g.copy(sk.off.bootAnkle)
          .applyQuaternion(S.rot[l + 2])
          .add(S.pos[l + 2]);
        const d = _w.distanceTo(_g),
          m = sk.thigh + sk.shin;
        out[k++] = 30 * (Math.max(0, d - 0.97 * m) - Math.max(0, 0.29 * m - d));
        out[k++] = 0;
      }
      // armen kan kun række så langt
      out[k++] = 20 * Math.max(0, p.hand[fri].distanceTo(sk.off.shoulder[fri]) - (sk.upper + sk.grip) * 0.98);
      if (akse) {
        // grebets hånd ligger på skien
        S.rot[4 + hand * 2] && p.hand[hand].copy(_g0).sub(S.pos[2]).applyQuaternion(_q.copy(S.rot[2]).conjugate());
        skaev(rider, S, p, akse, bal);
        for (let i = 0; i < 3; i++) out[k++] = KB * bal[i];
        out[k++] = KS * bal[3];
        out[k++] = Im ? KI * Math.log(bal.I / Im) : 0; // så samlet eller strakt skal grebet være
      } else for (let i = 0; i < 5; i++) out[k++] = 0;
      return D;
    };
  let x = start ? start.slice() : pref.slice(),
    lam = 0.05;
  const cost = (r) => {
      let s = 0;
      for (let i = 0; i < nR; i++) s += r[i] * r[i];
      return s;
    },
    r2 = new Float64Array(nR),
    Jm = Array.from({ length: N }, () => new Float64Array(nR));
  let D = evalR(x, res),
    c = cost(res);
  for (let it = 0; it < 26; it++) {
    for (let j = 0; j < N; j++) {
      const h = PAR[j][2] * 0.02,
        y = x.slice();
      y[j] += h;
      evalR(y, r2);
      for (let i = 0; i < nR; i++) Jm[j][i] = (r2[i] - res[i]) / h;
    }
    let ok = false;
    for (let t = 0; t < 8 && !ok; t++) {
      const A = Array.from({ length: N }, () => new Float64Array(N + 1));
      for (let a = 0; a < N; a++) {
        for (let b = 0; b < N; b++) for (let i = 0; i < nR; i++) A[a][b] += Jm[a][i] * Jm[b][i];
        A[a][a] += lam * (A[a][a] + 1e-6);
        for (let i = 0; i < nR; i++) A[a][N] -= Jm[a][i] * res[i];
      }
      const dx = gauss(A),
        y = x.map((v, i) => clamp(v + dx[i], PAR[i][3], PAR[i][4])),
        D2 = evalR(y, r2),
        c2 = cost(r2);
      if (c2 < c) {
        ok = true;
        const gain = c - c2;
        x = y;
        c = c2;
        D = D2;
        res.set(r2);
        lam = Math.max(1e-4, lam * 0.3);
        if (gain < 1e-5) it = 99;
      } else lam *= 5;
    }
    if (!ok) break;
  }
  evalR(x, res);
  const out = writeGrab(rider, x, hand, si, p, G);
  out.x = x;
  out.cost = c; // hvor godt stillingen opfylder alle ønsker på én gang
  out.free = new Vector3((fri ? 1 : -1) * x[11], x[12], x[13]);
  out.I = akse ? skaev(rider, S, p, akse, bal).I / rider.inertiK : 0;
  out.bal = akse ? skaev(rider, S, p, akse, bal).slice() : null;
  out.Iu = bal.I;
  out.gap = Math.max(0, D - (sk.upper + sk.grip)); // hvor meget armen mangler. 0 = grebet kan nås
  out.slack = sk.upper + sk.grip - D;
  // Albuen: prøv alle retninger rundt om armen, og tag den, skulderleddet har mest plads til.
  const sg = hand ? 1 : -1,
    sh = sk.off.shoulder[hand],
    t = grabPoint(rider, out, si, G.along, side, new Vector3())
      .sub(S.pos[2])
      .applyQuaternion(S.rot[2].clone().conjugate()),
    d = t.clone().sub(sh).normalize(),
    u = new Vector3(0, 0, 1).addScaledVector(d, -d.z).normalize(),
    v = new Vector3().crossVectors(d, u),
    Q0 = new Quaternion()
      .setFromAxisAngle(AX, 30 * DEG)
      .premultiply(new Quaternion().setFromAxisAngle(AZ, 40 * sg * DEG))
      .conjugate(),
    pole = new Vector3();
  let best = Infinity;
  for (let k = 0; k < 36; k++) {
    const a = (k / 36) * Math.PI * 2;
    pole.copy(u).multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a));
    solveLimb(sh, t, sk.upper, sk.grip, pole, 1, _q);
    _q.premultiply(Q0);
    let tw = 2 * Math.atan2(_q.y, _q.w);
    if (tw > Math.PI) tw -= 2 * Math.PI;
    if (tw < -Math.PI) tw += 2 * Math.PI;
    const sw = 2 * Math.acos(Math.min(1, Math.hypot(_q.y, _q.w))),
      cst =
        Math.max(0, Math.abs(tw) - 1.15) ** 2 * 6 +
        Math.max(0, sw - 1.6) ** 2 * 6 +
        tw * tw * 0.05 -
        pole.x * sg * 0.12;
    if (cst < best) {
      best = cst;
      out.pole[hand].copy(pole);
    }
  }
  out.shoulder = best;
  return out;
}

function gauss(A) {
  const n = A.length;
  for (let i = 0; i < n; i++) {
    let m = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[m][i])) m = r;
    [A[i], A[m]] = [A[m], A[i]];
    const d = A[i][i] || 1e-12;
    for (let r = i + 1; r < n; r++) {
      const f = A[r][i] / d;
      if (f) for (let c = i; c <= n; c++) A[r][c] -= f * A[i][c];
    }
  }
  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let s = A[i][n];
    for (let c = i + 1; c < n; c++) s -= A[i][c] * x[c];
    x[i] = s / (A[i][i] || 1e-12);
  }
  return x;
}

/** Samlet, midt imellem og strakt: kroppens inerti i et greb for hver af akserne i AKSER. Et spin om kroppens længde er meget lettere end et flip. */
const FLIP = [6, 8, 10.5],
  SPIN = [3, 4, 5.5],
  SKRAA = [4.4, 5.8, 7.6],
  TRIN = [null, FLIP, SPIN, FLIP, SKRAA, SKRAA, SKRAA, SKRAA, FLIP, FLIP];

/** En fundet stilling. Den gemmes, så den kun regnes én gang. */
export function grabPose(rider, i, G, si, side, akse = 0, Im = 0, start = null, id = 0) {
  const k = `${i},${si},${side},${G.along},${G.pitch},${G.tuck},${G.spread},${G.arch},${G.tx ?? 0},${G.ty ?? 0},${akse},${Im},${id}`;
  return (rider.grabCache[k] ??= Object.assign(
    solveGrab(rider, G, i, si, side, AKSER[akse], Im * rider.inertiK, start),
    { arg: [i, si, G.spread ?? 0] },
  ));
}

/**
 * Grebet, gjort så samlet eller så strakt, at hele kroppens inerti om rotationsaksen bliver In (målt som for en krop på 75 kg).
 * Hånden når stadig skien. Sådan styrer rytteren farten på sin rotation uden at slippe grebet.
 * tx og ty (-1 til 1) er spillerens tweak: hofte og skuldre hver sin vej, og spids eller hale skubbet ud.
 */
export function grabShape(rider, i, G, si, side, akse, In, tx = 0, ty = 0) {
  // Først en stilling, hvor hånden når skien. Med den som udgangspunkt findes den, der også er i balance. Omvendt sætter løseren sig fast med hånden i den tomme luft.
  const B = grabPose(rider, i, G, si, side, 0);
  if (
    akse &&
    rider.paaVej &&
    !rider.grabCache[
      `${i},${si},${side},${G.along},${G.pitch},${G.tuck},${G.spread},${G.arch},0,0,${akse},${TRIN[akse][2]},0`
    ]
  )
    akse = 0; // baggrundstråden er ikke nået hertil
  let M = B,
    E = B,
    k = 0;
  const T = TRIN[akse];
  if (akse) {
    const M0 = grabPose(rider, i, G, si, side, akse, T[1]),
      M1 = grabPose(rider, i, G, si, side, akse, T[1], B.x, 1);
    M = M0.gap > 0.012 || (M1.gap < 0.012 && M1.cost < M0.cost) ? M1 : M0; // to udgangspunkter, den bedste vinder
    if (M.gap > 0.012 && M.gap > B.gap) M = E = B;
    else if (In !== undefined) {
      E = grabPose(rider, i, G, si, side, akse, In < M.I ? T[0] : T[2], M.x);
      const d = E.I - M.I;
      k = Math.abs(d) < 0.15 || E.gap > 0.012 ? 0 : clamp((In - M.I) / d, 0, 1);
    }
  }
  if (!k && !tx && !ty) return M;
  const o = (rider.grabOut[i] ??= {
    x: M.x.slice(),
    pelvis: M.pelvis.clone(),
    spine: M.spine.clone(),
    free: M.free.clone(),
    pole: M.pole.map((p) => p.clone()),
    foot: M.foot.map((f) => ({ p: f.p.clone(), q: f.q.clone() })),
  });
  for (let q = 0; q < N; q++) o.x[q] = M.x[q] + (E.x[q] - M.x[q]) * k;
  o.free.copy(M.free).lerp(E.free, k);
  o.pole[i].copy(M.pole[i]).lerp(E.pole[i], k);
  o.gap = Math.max(M.gap, E.gap * k);
  // Tweaks: en løst stilling for hver retning, lagt oveni med pindens udslag
  for (const [v, a, b] of [
    [tx, Math.sign(tx), 0],
    [ty, 0, Math.sign(ty)],
  ]) {
    if (!v) continue;
    const w = Math.min(1, Math.abs(v)),
      P = grabPose(rider, i, { ...G, tx: a, ty: b }, si, side, akse, akse ? T[1] : 0, M.x);
    if (P.gap > 0.02) continue;
    for (let q = 0; q < N; q++) o.x[q] = clamp(o.x[q] + (P.x[q] - M.x[q]) * w, PAR[q][3], PAR[q][4]);
    o.free.addScaledVector(P.free, w).addScaledVector(M.free, -w);
    o.pole[i].addScaledVector(P.pole[i], w).addScaledVector(M.pole[i], -w);
    o.gap = Math.max(o.gap, P.gap * w);
  }
  o.pole[i].normalize();
  writeGrab(rider, o.x, i, si, o, G);
  o.I = M.I + (E.I - M.I) * k;
  return o;
}

/** Alt, der kan blive brug for med en hånd og et greb, så det ligger klar. */
export function loesAlt(rider, [i, G, si, side], akse) {
  for (const In of akse ? [0, 99] : [undefined]) grabShape(rider, i, G, si, side, akse, In);
  for (const [a, b] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ])
    grabShape(rider, i, G, si, side, akse, undefined, a, b);
}
/** Alle greb, rytteren kan lave: [hånd, greb, ski, side]. */
export function alleGreb(gear, grabs, goofy) {
  const L = [];
  if (gear === 'board')
    for (const h of ['front', 'back'])
      for (const G of Object.values(grabs.board[h]))
        L.push([(h === 'front') !== !!goofy ? 0 : 1, G, 0, G.side * (goofy ? -1 : 1)]);
  else
    for (const G of Object.values(grabs.ski))
      for (const i of [0, 1]) {
        const si = G.ski === 'same' ? i : 1 - i;
        L.push([i, G, si, G.side * (si ? 1 : -1)]);
      }
  return L;
}
/** Stillinger mellem trådene: kun tal ud, og den fulde stilling bygget op igen på den anden side. */
export const pak = (P) => [
  P.arg,
  P.x,
  P.pole[P.arg[0]].toArray(),
  P.free.toArray(),
  P.cost,
  P.I,
  P.gap,
  P.slack,
  P.shoulder,
];
export function pakUd(rider, [arg, x, pole, free, cost, I, gap, slack, shoulder]) {
  const [i, si, spread] = arg,
    p = {
      pelvis: new Quaternion(),
      spine: new Quaternion(),
      pole: [new Vector3(-0.5, -0.3, 0.8), new Vector3(0.5, -0.3, 0.8)],
      foot: [0, 1].map(() => ({ p: new Vector3(), q: new Quaternion() })),
    };
  writeGrab(rider, x, i, si, p, { spread });
  p.pole[i].fromArray(pole);
  return Object.assign(p, { arg, x, free: new Vector3(...free), cost, I, gap, slack, shoulder });
}
