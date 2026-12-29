import { Matrix4, Quaternion, Vector3 } from 'three';
import { AX, AY, AZ, DEG, clamp, lerp } from './math.js';

/** Kropsdele. Rækkefølgen er også rækkefølgen i replay-data. */
export const PART = {
  pelvis: 0,
  abdomen: 1,
  chest: 2,
  head: 3,
  armUL: 4,
  armLL: 5,
  armUR: 6,
  armLR: 7,
  thighL: 8,
  shinL: 9,
  bootL: 10,
  thighR: 11,
  shinR: 12,
  bootR: 13,
};
export const NPART = 14;

/** Mål for kroppen i neutral stilling (arme ned langs siden), meter. */
export function makeSkeleton(body) {
  const k = body.height / 1.78,
    m = body.weight / 75,
    fat = Math.sqrt(m / k),
    kl = k * (body.legs ?? 1),
    ka = k * (body.arms ?? 1);
  const S = {
    k,
    fat,
    ankleY: 0.125,
    ankleZ: 0.045,
    shin: 0.41 * kl,
    thigh: 0.43 * kl,
    hipW: 0.092 * k,
    hipDrop: 0.06 * k,
    toSpine1: 0.075 * k,
    abd: 0.16 * k,
    chest: 0.23 * k,
    shoulderUp: 0.205 * k,
    shoulderW: 0.182 * k,
    neckUp: 0.27 * k,
    headUp: 0.135 * k,
    upper: 0.285 * ka,
    fore: 0.255 * ka,
    grip: 0.335 * ka,
    mass: [10.5, 9, 17.5, 5.4, 2.2, 1.9, 2.2, 1.9, 8.6, 3.6, 2.1, 8.6, 3.6, 2.1].map((x, i) =>
      i === 3 || i === 10 || i === 13 ? x : x * m,
    ),
  };
  // spine1 = pelvis->abdomen, spine2 = abdomen->chest (afstande fra kroppens center)
  S.off = {
    pelvisToSpine: new Vector3(0, S.toSpine1, 0),
    abdBottom: new Vector3(0, -S.abd / 2, 0),
    abdTop: new Vector3(0, S.abd / 2, 0),
    chestBottom: new Vector3(0, -S.chest / 2, 0),
    chestNeck: new Vector3(0, S.neckUp - S.chest / 2, 0),
    headBottom: new Vector3(0, -S.headUp, 0),
    shoulder: [
      new Vector3(-S.shoulderW, S.shoulderUp - S.chest / 2, 0),
      new Vector3(S.shoulderW, S.shoulderUp - S.chest / 2, 0),
    ],
    upTop: new Vector3(0, S.upper / 2, 0),
    upBot: new Vector3(0, -S.upper / 2, 0),
    foreTop: new Vector3(0, S.fore / 2, 0),
    grip: new Vector3(0, S.fore / 2 - S.grip, 0),
    hip: [new Vector3(-S.hipW, -S.hipDrop, 0), new Vector3(S.hipW, -S.hipDrop, 0)],
    thTop: new Vector3(0, S.thigh / 2, 0),
    thBot: new Vector3(0, -S.thigh / 2, 0),
    shTop: new Vector3(0, S.shin / 2, 0),
    shBot: new Vector3(0, -S.shin / 2, 0),
    // støvlens center ligger 0.105 over sålen (skiens underside) og ankelleddet 2 cm højere og 4,5 cm bag midten
    bootAnkle: new Vector3(0, 0.02, 0.045),
    bootSole: new Vector3(0, -0.105, 0),
  };
  return S;
}

const _d = new Vector3(),
  _x = new Vector3(),
  _y = new Vector3(),
  _z = new Vector3(),
  _u = new Vector3(),
  _m = new Matrix4(),
  _q = new Quaternion();

/**
 * To-knogle IK. Knoglerne peger langs -Y, hængsel om X. dir = +1: arm (albue bagud, bøjer fremad), -1: ben (knæ fremad, bøjer bagud).
 * Skriver øverste knogles rotation og returnerer hængselvinklen (rotation om X af nederste i forhold til øverste).
 */
export function solveLimb(root, target, l1, l2, pole, dir, outQ) {
  _d.subVectors(target, root);
  let D = _d.length();
  if (D < 1e-5) {
    _d.set(0, -1, 0);
    D = 1e-5;
  }
  _d.divideScalar(D);
  D = clamp(D, Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.9995);
  const A = Math.acos(clamp((l1 * l1 + D * D - l2 * l2) / (2 * l1 * D), -1, 1)),
    K = Math.acos(clamp((l1 * l1 + l2 * l2 - D * D) / (2 * l1 * l2), -1, 1));
  _x.crossVectors(_d, pole);
  if (dir > 0) _x.negate();
  if (_x.lengthSq() < 1e-8) _x.copy(AX);
  _x.normalize();
  _u.copy(_d).applyAxisAngle(_x, dir > 0 ? -A : A);
  _y.copy(_u).negate();
  _z.crossVectors(_x, _y);
  outQ.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
  return dir > 0 ? Math.PI - K : -(Math.PI - K);
}

/**
 * Regner en hel stilling ud fra få tal (ingen keyframes): hofte, ryg, hænder og fødder i fodrammen F
 * (origo midt mellem fødderne på skiens underside, Y = skiens normal, -Z = rytterens næse).
 * Hoften flyttes, så tyngdepunktet lander det ønskede sted over fødderne.
 */
export class PoseSolver {
  constructor(sk) {
    this.sk = sk;
    this.pos = Array.from({ length: NPART }, () => new Vector3());
    this.rot = Array.from({ length: NPART }, () => new Quaternion());
    this.knee = [0, 0];
    this.elbow = [0, 0];
    this.rise = 0;
    this.com = new Vector3();
    this.P = new Vector3(0, 0.95, 0.05);
    this.M = sk.mass.reduce((a, b) => a + b, 0);
  }
  /** p: {ext, comX, comZ, pelvis:Q, spine:Q, head:Q, hand:[V,V] (brystramme), pole:[V,V], foot:[{p:V,q:Q},..]} */
  solve(p, iters = 3) {
    const { sk, pos, rot, P } = this,
      o = sk.off,
      legMax = sk.thigh + sk.shin,
      half = new Quaternion().slerp(p.spine, 0.5),
      t = new Vector3(),
      t2 = new Vector3();
    rot[0].copy(p.pelvis);
    rot[1].copy(rot[0]).multiply(half);
    rot[2].copy(rot[1]).multiply(half);
    rot[3].copy(rot[2]).multiply(p.head);
    const footY = (p.foot[0].p.y + p.foot[1].p.y) / 2;
    P.y = footY + sk.ankleY + sk.hipDrop + Math.min(0.985, p.ext + this.rise) * legMax;
    for (let it = 0; it < iters; it++) {
      pos[0].copy(P);
      t.copy(o.pelvisToSpine).applyQuaternion(rot[0]).add(pos[0]);
      pos[1].copy(o.abdBottom).applyQuaternion(rot[1]).negate().add(t);
      t.copy(o.abdTop).applyQuaternion(rot[1]).add(pos[1]);
      pos[2].copy(o.chestBottom).applyQuaternion(rot[2]).negate().add(t);
      t.copy(o.chestNeck).applyQuaternion(rot[2]).add(pos[2]);
      pos[3].copy(o.headBottom).applyQuaternion(rot[3]).negate().add(t);
      for (let i = 0; i < 2; i++) {
        const a = 4 + i * 2,
          sh = o.shoulder[i];
        this.elbow[i] = solveLimb(sh, p.hand[i], sk.upper, sk.grip, p.pole[i], 1, _q);
        rot[a].copy(rot[2]).multiply(_q);
        t.copy(sh).applyQuaternion(rot[2]).add(pos[2]);
        pos[a].copy(o.upTop).applyQuaternion(rot[a]).negate().add(t);
        t.copy(o.upBot).applyQuaternion(rot[a]).add(pos[a]);
        rot[a + 1].copy(rot[a]).multiply(_q.setFromAxisAngle(AX, this.elbow[i]));
        pos[a + 1]
          .copy(o.foreTop)
          .applyQuaternion(rot[a + 1])
          .negate()
          .add(t);
        const l = 8 + i * 3,
          F = p.foot[i],
          hip = t.copy(o.hip[i]).applyQuaternion(rot[0]).add(pos[0]);
        pos[l + 2].copy(o.bootSole).applyQuaternion(F.q).negate().add(F.p);
        rot[l + 2].copy(F.q);
        t2.copy(o.bootAnkle)
          .applyQuaternion(F.q)
          .add(pos[l + 2]);
        const pole = _y
          .clone()
          .set(0, 0, -1)
          .applyQuaternion(F.q)
          .lerp(_z.set(0, 0, -1).applyQuaternion(rot[0]), 0.4);
        this.knee[i] = solveLimb(hip, t2, sk.thigh, sk.shin, pole, -1, rot[l]);
        pos[l].copy(o.thTop).applyQuaternion(rot[l]).negate().add(hip);
        t.copy(o.thBot).applyQuaternion(rot[l]).add(pos[l]);
        rot[l + 1].copy(rot[l]).multiply(_q.setFromAxisAngle(AX, this.knee[i]));
        pos[l + 1]
          .copy(o.shTop)
          .applyQuaternion(rot[l + 1])
          .negate()
          .add(t);
      }
      const c = this.com.set(0, 0, 0);
      for (let i = 0; i < NPART; i++) c.addScaledVector(pos[i], sk.mass[i]);
      c.divideScalar(this.M);
      const cx = (p.foot[0].p.x + p.foot[1].p.x) / 2,
        cz = (p.foot[0].p.z + p.foot[1].p.z) / 2;
      P.x += (cx + p.comX - c.x) * 1.15;
      P.z += (cz + p.comZ - c.z) * 1.15;
      P.x = clamp(P.x, cx - 0.45, cx + 0.45);
      P.z = clamp(P.z, cz - 0.5, cz + 0.5);
      // Støvleskaftet kan kun lægges så langt frem. Rækker anklen ikke, rejser kroppen sig, i stedet for at bede om en umulig stilling.
      let flex = 0;
      for (let i = 0; i < 2; i++) {
        _q.copy(rot[10 + i * 3])
          .conjugate()
          .multiply(rot[9 + i * 3]);
        _z.set(0, 1, 0).applyQuaternion(_q);
        flex = Math.max(flex, Math.atan2(-_z.z, _z.y));
      }
      this.ankleFlex = flex;
      this.rise = clamp(this.rise + (flex - (p.maxFlex ?? 0.47)) * 0.3, 0, 0.45);
      P.y = footY + sk.ankleY + sk.hipDrop + Math.min(0.985, p.ext + this.rise) * legMax;
    }
    return this;
  }
}

export { AX, AY, AZ, DEG, lerp };
