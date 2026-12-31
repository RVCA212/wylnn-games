/** Runs in a browser: paints the skies and the prints of the park. See `../bake-pictures.mjs`. */
import { LinearSRGBColorSpace, Mesh, NoToneMapping, OrthographicCamera, PlaneGeometry, Scene, SRGBColorSpace, NeutralToneMapping, PerspectiveCamera, ShaderMaterial, Vector3, WebGLRenderer } from 'three';
import { MOODS, sunOf } from '../../src/render/moods.ts';
import { Himmel } from './himmel.js';
import { FONT, NAME, both, peaks, word } from './logo.js';

/** A sky as the game unrolls it: round the compass from left to right, and from the horizon (below) to the top. */
window.sky = (id, W, H) => {
  const mood = MOODS.find((m) => m.id === id);
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const r = new WebGLRenderer({ canvas, preserveDrawingBuffer: true });
  r.setSize(W, H, false);
  r.outputColorSpace = SRGBColorSpace;
  r.toneMapping = NeutralToneMapping;
  r.toneMappingExposure = mood.exp;
  const sky = new Himmel(r);
  // the sun itself is drawn by the game
  sky.mesh.material.fragmentShader = sky.mesh.material.fragmentShader.replace('else lys += uSunC * (smoothstep(0.99990, 0.99996, sd) * 42.0 + pow(sd, 2200.0) * 5.0);', '').replace('vec3 d = normalize(vD);', 'vec2 uq = gl_FragCoord.xy / vec2(' + W + '.0, ' + H + '.0); float qa = (uq.x - 0.5) * 6.2831853, qe = uq.y * uq.y * 1.5707963; vec3 d = vec3(sin(qa) * cos(qe), sin(qe), cos(qa) * cos(qe));');
  sky.mesh.material.vertexShader = 'varying vec3 vD; void main(){ vD = position; gl_Position = vec4(position.xy * 2.0, 0.5, 1.0); }';
  sky.mesh.geometry = new PlaneGeometry(1, 1);
  sky.mesh.material.side = 2;
  sky.setTime({ ...mood, ...mood.sky }, new Vector3(...sunOf(mood)));
  sky.update(37);
  const s = new Scene();
  s.add(sky.mesh);
  r.setRenderTarget(null);
  r.render(s, new PerspectiveCamera());
  return canvas.toDataURL('image/png');
};

const sheet = (W, H, draw) => {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  draw(c.getContext('2d'));
  return c.toDataURL('image/png');
};

/** Everything that is printed on something, on one sheet. The places are in `src/render/prints.ts`. */
window.prints = (P, lb) =>
  sheet(2048, 1024, (g) => {
    const on = ([x, y, w, h], draw) => { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); draw(w, h); g.restore(); };
    on(P.peaks, (w, h) => peaks(g, w / 2, h / 2, w * 0.96, '#ffffff'));
    on(P.logo, (w, h) => both(g, w, h, '#ffffff'));
    on(P.word, (w, h) => word(g, w / 2, h / 2, w * 0.98, '#ffffff'));
    // it stands on the sign over the start, whose top is a little above the foot of this field
    on(P.crest, (w, h) => peaks(g, w / 2, h * 0.86 - w * 0.29, w * 0.87, '#ffe94a', '#171d36'));
    on(P.sign, (W, H0) => {
      const H = W / lb;
      g.scale(1, H0 / H);
      g.fillStyle = '#171d36'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#f0641e'; g.fillRect(0, H * 0.9, W, H * 0.1);
      word(g, W / 2, H * 0.46, W * 0.5, '#ffffff');
      for (const s of [-1, 1]) peaks(g, W / 2 + s * W * 0.36, H * 0.46, H * 0.72, '#ffe94a');
    });
    // the ski, tip to the left: white is the second colour of the ski, the rest is its first
    on(P.top, (w, h) => {
      g.translate(0, h / 2);
      g.save(); g.translate(w * 0.135, 0); g.rotate(-Math.PI / 2); peaks(g, 0, 0, h * 0.86, '#ffffff'); g.restore();
      word(g, w * 0.285, 0, w * 0.17, '#ffffff');
      word(g, w * 0.8, 0, w * 0.2, '#ffffff');
    });
    on(P.base, (w, h) => {
      g.fillStyle = '#ffffff';
      g.font = `bold ${h * 1.05}px ${FONT}`;
      g.textAlign = 'center';
      const step = (w * 0.8) / NAME.length;
      [...NAME].forEach((letter, i) => {
        g.save();
        g.translate(w / 2 + (i - (NAME.length - 1) / 2) * step, h / 2);
        g.rotate(-Math.PI / 2);
        g.fillText(letter, 0, h * 0.38);
        g.restore();
      });
    });
  });

/** The marks of the game for the menus: on nothing. */
window.logo = (W, H) => sheet(W, H, (g) => both(g, W, H, '#ffe94a', '#ffffff'));
window.peaks = (S) => sheet(S, S, (g) => peaks(g, S / 2, S / 2, S * 0.94, '#ffffff'));

window.icon = (svg, W, H = W) => new Promise((done) => {
  const i = new Image();
  i.onload = () => done(sheet(W, H, (g) => g.drawImage(i, 0, 0, W, H)));
  i.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
});
