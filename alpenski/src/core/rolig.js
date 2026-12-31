import { Quaternion, Vector3 } from 'three';
import { emptyInput } from './controller.js';
import { clamp, smooth } from './math.js';

const HZ = 480, // fysikskridt i sekundet, som i sim.js
  KORT = 0.25 * HZ, // så længe kører han mindst på stedet, før starten vises. Kortere er ikke nok på tværs af bakken
  LANG = HZ, // og højst så længe. Ved lav tyngde falder han langsommere ned på plads
  DAEMP = 0.06, // så stor en del af kroppens egne bevægelser tages væk i hvert skridt imens. Så synker han de 3 cm ned i benene uden at svinge over
  _q = new Quaternion(),
  A = {},
  B = {};

/**
 * En rolig start fra mærket: han skal stå, som om han allerede havde kørt lidt med den fart på det sted.
 * Et almindeligt startsted sætter ham vinkelret på sneen en centimeter oppe, og det går fint med farten ned ad en jævn bakke. Et mærke kan sidde hvor som helst:
 * i pudder ligger skiene dybt ved lav fart og næsten øverst ved høj, og på tværs af en stejl bakke skal kroppen være i lod og skiene på kant.
 * `stil(M, p)` er startens egen opstilling i sim.js: styringen finder sin stilling, og kroppen sættes i den.
 */
export function rolig(sim, stil, M0, at, v, n, f, right) {
  const { ctrl: c, tw, terrain } = sim,
    pow = terrain.powder(at.x, at.z),
    // hoppets tryk (i m/s²), når sneen krummer op foran en kicker, og et lettere tryk over en bule
    pres = clamp(
      krumning(terrain, at, f, pow ? 2 : 1) * v.lengthSq(),
      -0.6 * tw.gravity * n.y,
      3 * Math.max(9.81, tw.gravity),
    ),
    M = M0.clone(),
    p = at.clone();
  c.glider = smooth(0.5, 0.9, -f.y / Math.max(0.03, Math.sqrt(1 - n.y * n.y))); // peger skiene ned ad bakken, er han på vej fra første øjeblik (se #balance i controller.js)
  for (let i = 0; i < 3; i++) {
    // kroppen peger den vej, styringen vil have den, og skiene kommer med på kant
    M.copy(M0).premultiply(
      _q.setFromAxisAngle(f, clamp(Math.atan2(c.aDes.dot(right), Math.max(0.2, c.aDes.dot(n))), -0.55, 0.55)),
    );
    stil(M, p);
  }
  iDybden(sim, M, p, v, pow, tw.gravity * n.y + pres);
  paaStedet(sim, v, n, pres);
}

/** Sætter ham netop så dybt, at sneen bærer ham. Dybden er forskellig på kant, i pudder og ved fart, så sneens egen beregning svarer for hver højde. Et par centimeter forkert, og han hopper. */
function iDybden({ rider: r, tw }, M, p, v, pow, tyngde) {
  const y = p.y;
  let lo = -0.08,
    hi = pow + 0.08;
  for (let i = 0; i < 12; i++) {
    const h = (lo + hi) / 2;
    r.place(r.pose, p.setY(y + h), M, v);
    r.contactForces(1 / HZ, tw);
    if (r.Fn > r.total * tyngde) lo = h;
    else hi = h;
  }
  r.place(r.pose, p, M, v);
  for (const b of r.bodies) {
    // de prøvede kræfter må ikke være der, når turen begynder
    b.ResetForce();
    b.ResetTorque();
  }
}

/** Hvor meget sneen krummer opad den vej, han kører (1/meter). Foran en kicker presser den ham ned i knæ, og det tryk skal han stå med fra begyndelsen. */
function krumning(T, at, f, d) {
  T.sample(at.x + f.x * d, at.z + f.z * d, A);
  T.sample(at.x - f.x * d, at.z - f.z * d, B);
  return ((B.nx - A.nx) * f.x + (B.ny - A.ny) * f.y + (B.nz - A.nz) * f.z) / (2 * d);
}

/** Som på et løbebånd: fysikken kører, men stedet og farten ligger fast. Alle kroppe flyttes lige langt og får samme fart lagt til, så det ændrer intet ved kroppen selv. */
function paaStedet(sim, v, n, pres) {
  const { rider: r, ctrl: c, phys } = sim,
    { r: P, q: Q, v: V, v2: W } = phys,
    tid = sim.time,
    p0 = r.feet.clone(),
    dp = new Vector3(),
    dv = new Vector3(),
    k = 1 - DAEMP,
    sving = c.yawRate, // uden styring drejer han ned ad bakken, og kroppen læner sig allerede ind i det sving
    ned = pres / HZ, // på et løbebånd krummer sneen ikke, så trykket lægges til som ekstra vægt
    maal = n.y + pres / sim.tw.gravity; // det tryk, sneen skal ende med at give ham
  sim.input = emptyInput(); // man trykker ofte △, mens man stadig bremser eller vrider sig fra forsøget før
  sim.fine = true;
  for (let i = 1, ro = 0, slut = false; !slut && !c.crashed; i++) {
    sim.step();
    ro = Math.abs(c.load - maal) < 0.06 ? ro + 1 : 0;
    slut = (i >= KORT && ro > 24) || i >= LANG; // trykket har ligget stille i 0,05 s
    c.phiI = c.yawRate = 0; // retningen ligger fast her, så der er ingen kurs at rette
    r.read();
    dp.copy(p0).sub(r.feet);
    dp.addScaledVector(n, -dp.dot(n)); // op og ned må han selv finde sin plads
    dv.copy(v).sub(r.vcom);
    dv.addScaledVector(n, -dv.dot(n));
    for (let j = 0; j < r.n; j++) {
      const a = j * 3,
        e = j * 4;
      P.Set(r.pos[a] + dp.x, r.pos[a + 1] + dp.y, r.pos[a + 2] + dp.z);
      Q.Set(r.rot[e], r.rot[e + 1], r.rot[e + 2], r.rot[e + 3]);
      if (!slut)
        V.Set(
          v.x + (r.vel[a] + dv.x - v.x) * k - n.x * ned,
          v.y + (r.vel[a + 1] + dv.y - v.y) * k - n.y * ned,
          v.z + (r.vel[a + 2] + dv.z - v.z) * k - n.z * ned,
        );
      else V.Set(v.x, v.y, v.z); // til sidst er farten præcis den valgte
      W.Set(r.ang[a] * k, r.ang[a + 1] * k, r.ang[a + 2] * k);
      phys.put(j, P, Q, V, W);
    }
  }
  r.read();
  r.momentum();
  sim.time = tid;
  sim.tickN = sim.left = 0;
  sim.fine = false;
  c.yawRate = sving; // ellers læner han sig ind i et sving, der ikke er begyndt, og vælter ved høj tyngde
  // Er stedet umuligt at stå på, falder han, når turen begynder. Så kommer beskeden om styrtet også.
  c.crashed = false;
  c.errT = c.buttT = 0;
}
