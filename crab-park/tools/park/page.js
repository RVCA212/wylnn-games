/** Runs in a browser: paints the skies and the prints of the park. See `../bake-pictures.mjs`. */
import { LinearSRGBColorSpace, Mesh, NoToneMapping, OrthographicCamera, PlaneGeometry, Scene, SRGBColorSpace, NeutralToneMapping, PerspectiveCamera, ShaderMaterial, Vector3, WebGLRenderer } from 'three';
import { MOODS, sunOf } from '../../src/render/moods.ts';
import { Himmel } from './himmel.js';
import { krabbe, KRABBE } from './logo.js';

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
    on(P.krabbe, (w, h) => krabbe(g, w / 2, h / 2, w * 0.98, '#ffffff'));
    on(P.logo, (w, h) => krabbe(g, w / 2, h / 2, Math.min(w * 0.98, h * 0.92), '#ffffff', 'samlet'));
    on(P.word, (w, h) => krabbe(g, w / 2, h / 2, w * 0.98, '#ffffff', 'ord'));
    on(P.crab, (w, h) => krabbe(g, w / 2, h / 2, w * 0.95, { krop: '#ff5a1f', bag: '#12161c', oeje: '#f4f1ea' }));
    on(P.sign, (W, H0) => {
      const H = W / lb;
      g.scale(1, H0 / H);
      g.fillStyle = '#12161c'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#ff5a1f'; g.fillRect(0, H * 0.9, W, H * 0.1);
      const b = Math.min(W * 0.62, H * 3.05);
      krabbe(g, W / 2, H * 0.47, b, '#f4f1ea', 'ord');
      g.fillStyle = '#ff5a1f';
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
        const x0 = W / 2 + s * (b / 2 + H * (0.2 + i * 0.1)), x1 = W / 2 + s * W * (0.485 - i * 0.05), y = H * (0.2 + i * 0.21);
        g.beginPath(); g.moveTo(x0, y); g.quadraticCurveTo((x0 + x1) / 2, y - H * 0.01, x1, y - H * 0.035); g.quadraticCurveTo((x0 + x1) / 2, y + H * 0.09, x0 + s * H * 0.05, y + H * 0.13); g.fill();
      }
    });
    // the ski, tip to the left: white is the second colour of the ski, the rest is its first
    on(P.top, (w, h) => {
      g.translate(0, h / 2);
      g.save(); g.translate(w * 0.135, 0); g.rotate(-Math.PI / 2); g.scale(1, 1); krabbe(g, 0, 0, h * 0.86, '#ffffff'); g.restore();
      krabbe(g, w * 0.285, 0, w * 0.17, '#ffffff', 'ord');
      krabbe(g, w * 0.8, 0, w * 0.2, '#ffffff', 'ord');
    });
    on(P.base, (w, h) => {
      g.fillStyle = '#ffffff';
      const step = (w * 0.8) / 8;
      [...'CRABPARK'].forEach((b, i) => {
        g.save();
        g.translate(w / 2 + (i - 3.5) * step + (i < 4 ? -0.014 : 0.014) * w, h / 2);
        g.rotate(-Math.PI / 2);
        const k = (h * 0.62) / 126;
        g.scale(k, k);
        g.translate(-KRABBE.bogstaver[b][0] / 2, 110);
        g.fill(new Path2D(KRABBE.bogstaver[b][1]), 'evenodd');
        g.restore();
      });
    });
  });

/** The mark of the game for the menus: white on nothing. */
window.mark = (kind, W, H, colors) => sheet(W, H, (g) => krabbe(g, W / 2, H / 2, Math.min(W * 0.94, 9e9), colors, kind));

window.icon = (svg, W, H = W) => new Promise((done) => {
  const i = new Image();
  i.onload = () => done(sheet(W, H, (g) => g.drawImage(i, 0, 0, W, H)));
  i.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
});
