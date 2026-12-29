import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Camera,
  Color,
  GLSL3,
  HalfFloatType,
  LinearFilter,
  Mesh,
  NoBlending,
  RGBAFormat,
  RawShaderMaterial,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  WebGLRenderTarget,
} from 'three';

/**
 * Himlen. Skyerne er ægte rumfang: lyset følges ind gennem dem mod solen. Det er dyrt, så de regnes én gang pr. lysstemning og gemmes i en kuppel.
 * Nordlyset regnes i en lille kuppel for hvert billede, for det er blødt og koster næsten ingenting.
 */

const STOEJ = `
float h3(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
float h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1,0)), f.x), mix(h2(i + vec2(0,1)), h2(i + vec2(1,1)), f.x), f.y); }
float fb2(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * n2(p); p = mat2(1.62, 1.18, -1.18, 1.62) * p + 11.3; a *= 0.5; } return s / 0.97; }
vec3 retning(vec2 uv){ float a = (uv.x - 0.5) * 6.2831853, e = uv.y * uv.y * 1.5707963; return vec3(sin(a) * cos(e), sin(e), cos(a) * cos(e)); }`;
const VS =
    'in vec3 position; out vec2 uv; void main(){ uv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  HOVED = 'precision highp float; in vec2 uv; out vec4 ud;\n';

// Skyerne: højder og afstande i kilometer over pisten
const SKYER = `uniform vec3 uSun, uSunC, uTop, uHor; uniform float uDaek, uSi, uNight, uBase, uTyk, uSeed, uSlør, uNed;
${STOEJ}
float hoejde(float t, vec3 d){ return t * d.y + t * t / 12740.0 * (1.0 - d.y * d.y); }
float taet(vec3 p, float h, bool fin){
  float x = (h - uBase) / uTyk; if (x < 0.0 || x > 1.0) return 0.0;
  vec3 q = p * 0.42 + uSeed;
  float f = n3(q) * 0.55 + n3(q * 2.13 + 7.1) * 0.29 + n3(q * 4.41 + 3.7) * 0.16;
  float top = smoothstep(0.0, 0.12, x) * smoothstep(1.0, 0.35, x);
  float k = f * (0.55 + 0.45 * top) + top * 0.18 - (1.0 - uDaek);
  if (k <= 0.0) return 0.0;
  if (fin) { vec3 r = p * 3.4 + uSeed; k -= (n3(r) * 0.6 + n3(r * 2.3) * 0.4) * 0.16 * (1.0 - 0.6 * smoothstep(0.0, 0.3, k)); }
  return clamp(k * 5.0, 0.0, 1.0);
}
float hg(float c, float g){ float a = 1.0 - g * g; return a / pow(1.0 + g * g - 2.0 * g * c, 1.5) * 0.0796; }
void main(){
  vec3 d = retning(uv); float y = max(d.y, 0.0); vec3 L = vec3(0.0); float T = 1.0;
  // højtliggende slør
  if (uSlør > 0.0 && d.y > 0.01) { vec2 q = d.xz / (d.y + 0.14) * 1.1; float f = fb2(q * vec2(0.7, 1.7) + uSeed), g = fb2(q * 2.7 + f * 1.9); float k = smoothstep(0.50, 0.95, f * 0.66 + g * 0.44) * smoothstep(0.01, 0.16, d.y) * uSlør; L += mix(uHor * 1.1, uSunC * 1.05, 0.5 + 0.35 * g) * k * (1.0 - uNight * 0.85); T *= 1.0 - k; }
  if (uDaek > 0.0 && d.y > 0.004) {
    float R = 6370.0, b = R * d.y, t0 = -b + sqrt(b * b + 2.0 * R * uBase), t1 = -b + sqrt(b * b + 2.0 * R * (uBase + uTyk)); float len = min(t1 - t0, 16.0), st = len / 64.0, t = t0 + st * h2(uv * 911.7);
    float c = dot(d, uSun), ph = mix(hg(c, 0.72), hg(c, -0.18), 0.42) * 9.0 + 0.35; vec3 S = vec3(0.0); float Tr = 1.0;
    for (int i = 0; i < 64; i++) {
      if (Tr < 0.02) break; vec3 p = d * t; float h = hoejde(t, d), k = taet(p, h, true);
      if (k > 0.001) {
        float od = 0.0, s = 0.05; vec3 q = p; for (int j = 0; j < 6; j++) { q += uSun * s; h = hoejde(t, d) + uSun.y * (s * 1.9); od += taet(q, hoejde(t, d) + dot(q - p, vec3(0, 1, 0)), j < 2) * s; s *= 1.7; }
        float x = clamp((hoejde(t, d) - uBase) / uTyk, 0.0, 1.0), ex = 9.0;
        // lyset bliver spredt mange gange: hver runde er svagere, men når længere ind
        float lys = exp(-od * ex) + 0.42 * exp(-od * ex * 0.28) + 0.16 * exp(-od * ex * 0.08);
        vec3 e = uSunC * uSi * lys * ph * 0.95 * (1.0 - 0.45 * exp(-k * 5.0)) + mix(uHor, uTop, 0.35) * (0.5 + 0.5 * x) + uSunC * uSi * uNed * (1.0 - 0.6 * x); // sol, himmellys og lys kastet op fra sneen
        float a = exp(-k * ex * st); S += Tr * e * (1.0 - a); Tr *= a;
      }
      t += st;
    }
    // langt væk drukner skyerne i dis
    float dis = 1.0 - exp(-t0 * 0.028); S = mix(S, uHor * (1.0 - Tr), dis * 0.8);
    float kant = smoothstep(0.004, 0.05, d.y); S *= kant; Tr = mix(1.0, Tr, kant);
    L = L * Tr + S; T *= Tr;
  }
  if (uNight > 0.5) {
    // Mælkevejen: et skråt bånd med mørke støvskyer foran
    vec3 n = normalize(vec3(0.62, 0.42, 0.66)); float b = dot(d, n), f = fb2(d.xz * 5.0 + d.y * 3.0), g = fb2(d.xz * 13.0 + 4.0); float m = exp(-b * b * 22.0) * (0.45 + 0.75 * f) - 0.55 * exp(-b * b * 90.0) * smoothstep(0.42, 0.7, g);
    L += T * vec3(0.30, 0.34, 0.50) * max(m, 0.0) * 0.085 * smoothstep(0.0, 0.25, d.y);
  }
  ud = vec4(L, T);
}`;

// Nordlys: tynde forhæng langs kurver, der bugter sig. Grønt forneden, violet foroven, og lodrette stråler, der løber hen ad dem
const NORD = `uniform float uT, uK; ${STOEJ}
float forhaeng(vec2 q, float t){
  vec2 w = vec2(n2(q * 0.55 + vec2(t * 0.020, 3.1)), n2(q * 0.55 + vec2(8.3, -t * 0.017))) - 0.5; q += w * 1.7;
  float a = n2(vec2(q.x * 0.42 + t * 0.012, q.y * 1.15)) - 0.5, b = n2(vec2(q.x * 0.36 - t * 0.010 + 5.0, q.y * 0.95 + 9.0)) - 0.47;
  float s = 0.42 + 0.58 * n2(vec2(q.x * 7.5 + t * 0.22, q.y * 1.4));
  return (exp(-a * a * 520.0) + 0.7 * exp(-b * b * 620.0)) * s;
}
void main(){
  vec3 d = retning(uv), c = vec3(0.0); if (d.y < 0.015) { ud = vec4(0.0); return; }
  float liv = 0.55 + 0.45 * sin(uT * 0.11) * sin(uT * 0.047 + 1.0), j = h2(uv * 517.3 + fract(uT)) ;
  for (int i = 0; i < 34; i++) {
    float x = (float(i) + j) / 34.0, h = 1.0 + x * 0.85; vec2 q = d.xz / (d.y + 0.055) * h * 0.92;
    float k = forhaeng(q, uT) * smoothstep(0.0, 0.05, x) * exp(-x * 3.1);
    c += k * mix(vec3(0.10, 1.0, 0.42), mix(vec3(0.10, 0.62, 0.85), vec3(0.72, 0.16, 0.85), smoothstep(0.35, 0.95, x)), smoothstep(0.10, 0.55, x));
  }
  float nord = 0.30 + 0.70 * smoothstep(-0.4, 0.75, -d.z); // stærkest ned over dalen
  ud = vec4(c * (0.085 * uK * liv * nord * smoothstep(0.015, 0.14, d.y) * smoothstep(1.0, 0.55, d.y)), 1.0);
}`;

export class Himmel {
  constructor(renderer) {
    this.r = renderer;
    this.u = {
      uTop: { value: new Color() },
      uHor: { value: new Color() },
      uSunC: { value: new Color() },
      uSun: { value: new Vector3(0, 1, 0) },
      uBaelte: { value: new Color(0, 0, 0) },
      uTime: { value: 0 },
      uNight: { value: 0 },
      uDis: { value: 0.3 },
      uDome: { value: null },
      uNord: { value: null },
    };
    const T = (w, h) => {
      const t = new WebGLRenderTarget(w, h, {
        type: HalfFloatType,
        format: RGBAFormat,
        minFilter: LinearFilter,
        magFilter: LinearFilter,
        depthBuffer: false,
        generateMipmaps: false,
      });
      t.texture.wrapS = RepeatWrapping;
      return t;
    };
    this.dome = T(1536, 640);
    this.nord = T(640, 256);
    this.u.uDome.value = this.dome.texture;
    this.u.uNord.value = this.nord.texture;
    this.uS = {
      uSun: this.u.uSun,
      uSunC: this.u.uSunC,
      uTop: this.u.uTop,
      uHor: this.u.uHor,
      uDaek: { value: 0.4 },
      uSi: { value: 1 },
      uNight: this.u.uNight,
      uBase: { value: 1.3 },
      uTyk: { value: 1.5 },
      uSeed: { value: 3 },
      uSlør: { value: 0.6 },
      uNed: { value: 0.2 },
    };
    this.uN = { uT: this.u.uTime, uK: { value: 1 } };
    const pas = (fs, uniforms) =>
      new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: VS,
        fragmentShader: HOVED + fs,
        uniforms,
        depthTest: false,
        depthWrite: false,
        blending: NoBlending,
      });
    this.mSky = pas(SKYER.replaceAll('uSlør', 'uSloer'), { ...this.uS, uSloer: this.uS.uSlør });
    this.mNord = pas(NORD, this.uN);
    this.cam = new Camera();
    this.s = new Scene();
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.q = new Mesh(g);
    this.q.frustumCulled = false;
    this.s.add(this.q);
    this.mesh = new Mesh(
      new SphereGeometry(1, 48, 24),
      new ShaderMaterial({
        side: BackSide,
        depthWrite: false,
        depthTest: false,
        fog: false,
        uniforms: this.u,
        vertexShader:
          'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
        fragmentShader: `varying vec3 vD; uniform vec3 uTop, uHor, uSunC, uSun, uBaelte; uniform float uTime, uNight, uDis; uniform sampler2D uDome, uNord;
          float h3(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
          vec3 stjerner(vec3 d, float n, float gr){ // små skiver i et net på himlen, med hver sin størrelse, farve og blinken
            vec3 q = d * n, i = floor(q), c = vec3(0.0); float r = h3(i); if (r < gr) return c; vec3 o = vec3(h3(i + 3.1), h3(i + 7.7), h3(i + 13.3)) * 0.6 + 0.2; float a = length(q - i - o), s = fract(r * 731.3);
            return mix(vec3(0.72, 0.82, 1.0), vec3(1.0, 0.84, 0.66), step(0.72, fract(r * 91.7))) * smoothstep(0.16 + 0.12 * s, 0.0, a) * (0.25 + 1.9 * s * s * s) * (0.82 + 0.18 * sin(uTime * (2.0 + 5.0 * s) + s * 40.0)); }
          void main(){
            vec3 d = normalize(vD); float y = max(d.y, 0.0);
            vec3 c = mix(uHor, uTop, 1.0 - exp(-y * 4.2));
            c = mix(c, uHor * 1.04, exp(-y * 16.0) * 0.6);
            float sd = max(dot(d, uSun), 0.0), sol = 1.0 - uNight;
            c += uSunC * (pow(sd, 60.0) * 0.22 + pow(sd, 6.0) * 0.10 + pow(sd, 14.0) * exp(-y * 6.0) * uDis) * (1.0 - uNight * 0.8);
            vec2 a = normalize(d.xz + 1e-5), b = normalize(uSun.xz + 1e-5); // jordens skygge og det lyserøde bånd over den, modsat solen
            c += uBaelte * max(-dot(a, b) * 0.6 + 0.4, 0.0) * exp(-pow((y - 0.15) / 0.09, 2.0));
            vec2 q = vec2(atan(d.x, d.z) * 0.15915494 + 0.5, sqrt(asin(min(y, 1.0)) * 0.63661977)); vec4 k = texture2D(uDome, q);
            vec3 lys = vec3(0.0);
            if (uNight > 0.5) {
              lys += (stjerner(d, 210.0, 0.984) * 0.9 + stjerner(d.zxy, 330.0, 0.978) * 0.42 + stjerner(d.yzx, 90.0, 0.993) * 1.8) * smoothstep(0.02, 0.22, d.y);
              float m = smoothstep(0.99955, 0.99965, sd); vec3 u = normalize(cross(uSun, vec3(0.0, 1.0, 0.0))), v = cross(u, uSun); vec2 e = vec2(dot(d, u), dot(d, v)) * 34.0;
              lys = mix(lys, vec3(0.92, 0.96, 1.05) * (1.5 - 0.55 * smoothstep(0.35, 0.65, h3(floor(vec3(e * 3.0, 1.0))) * 0.35 + 0.5 * sin(e.x * 5.0 + 1.0) * sin(e.y * 6.0) + 0.3)), m) + vec3(0.5, 0.62, 0.9) * pow(sd, 1400.0) * 0.5;
              lys += texture2D(uNord, q).rgb;
            } else lys += uSunC * (smoothstep(0.99990, 0.99996, sd) * 42.0 + pow(sd, 2200.0) * 5.0);
            c = (c + lys) * k.a + k.rgb;
            gl_FragColor = vec4(c, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
  }
  #koer(m, til) {
    const r = this.r,
      gl = r.getRenderTarget();
    this.q.material = m;
    r.setRenderTarget(til);
    r.render(this.s, this.cam);
    r.setRenderTarget(gl);
  }
  /** Ny lysstemning: skyerne regnes forfra. */
  setTime(T, dir) {
    const u = this.u,
      s = this.uS;
    u.uTop.value.setRGB(...T.top);
    u.uHor.value.setRGB(...T.hor);
    u.uSunC.value.setRGB(...T.sun);
    u.uSun.value.copy(dir);
    u.uNight.value = T.night ? 1 : 0;
    u.uDis.value = T.dis ?? 0.3;
    u.uBaelte.value.setRGB(...(T.baelte ?? [0, 0, 0]));
    s.uDaek.value = T.skyer ?? 0.4;
    s.uSi.value = T.skyLys ?? 1;
    s.uBase.value = T.skyBase ?? 1.3;
    s.uTyk.value = T.skyTyk ?? 1.4;
    s.uSeed.value = T.skySeed ?? 3;
    s.uSlør.value = T.slør ?? 0.5;
    s.uNed.value = T.skyNed ?? 0.2;
    this.uN.uK.value = T.nord ?? 0;
    this.#koer(this.mSky, this.dome);
    this.#koer(this.mNord, this.nord);
  }
  update(t) {
    this.u.uTime.value = t;
    if (this.uN.uK.value > 0) this.#koer(this.mNord, this.nord);
  }
}

/** Luften mellem kameraet og fjeldene: tættest i dalen, og varm og lysende ind mod solen. Deles af alle materialer i scenen. */
export const LUFT = {
  uLSol: { value: new Vector3(0, 1, 0) },
  uLSolC: { value: new Vector3(1, 1, 1) },
  uLTop: { value: new Vector3() },
  uLB: { value: 0.0022 },
  uLH: { value: 0 },
  uLG: { value: 0.5 },
};
export function luft(m) {
  if (!m || m.userData.luft || !m.isMeshStandardMaterial) return m;
  m.userData.luft = true;
  const f = m.onBeforeCompile,
    key = 'luft|' + (Object.hasOwn(m, 'customProgramCacheKey') ? m.customProgramCacheKey() : f.toString());
  m.onBeforeCompile = function (s, r) {
    f.call(this, s, r);
    Object.assign(s.uniforms, LUFT);
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec3 uLSol, uLSolC, uLTop; uniform float uLB, uLH, uLG;',
      )
      .replace(
        '#include <fog_fragment>',
        `#ifdef USE_FOG
      { vec3 wd = (vec4(-vViewPosition, 0.0) * viewMatrix).xyz; float fd = length(wd); wd /= max(fd, 1e-4);
        float a = clamp((cameraPosition.y - uLH) * uLB, -1.5, 6.0), k = clamp(wd.y * fd * uLB, -6.0, 12.0), od = fogDensity * fd * exp(-a) * (abs(k) < 1e-3 ? 1.0 : (1.0 - exp(-k)) / k), f = 1.0 - exp(-od);
        float ph = max(dot(wd, uLSol), 0.0); vec3 c = mix(fogColor, uLTop, clamp(wd.y * 2.2, 0.0, 0.5)) + uLSolC * uLG * (0.55 * pow(ph, 5.0) + 0.75 * pow(ph, 26.0));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, c, f); }
      #endif`,
      );
  };
  m.customProgramCacheKey = () => key;
  m.needsUpdate = true;
  return m;
}
