/**
 * Runs the game in a desktop browser, for work on it without a phone:
 *
 *     npm run browser            then open http://localhost:8090
 *     npm run browser out/       writes it into a folder instead, as a page that any place for files can show
 *
 * It bundles the game with react-native-web in place of React Native, gives
 * it a stand-in for the Wylnn app (browser/host.ts), and a canvas of the
 * browser in place of the phone's (browser/webgpu.tsx). The published game
 * has nothing of this in it: `wylnn build` starts at src/index.tsx.
 */
import { createServer } from 'node:http';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, context } from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.dirname(here);
const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', glb: 'model/gltf-binary', ttf: 'font/ttf', otf: 'font/otf' };
const ASSETS = /\.(png|jpe?g|mp3|wav|m4a|glb|ttf|otf)$/;

/** Width and height of a PNG or JPEG, which an `Image` without a style takes its size from. */
function sizeOf(bytes) {
  if (bytes.readUInt32BE(0) === 0x89504e47) return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
  for (let at = 2; at < bytes.length; ) {
    const mark = bytes[at + 1];
    if (mark >= 0xc0 && mark <= 0xcf && mark !== 0xc4 && mark !== 0xc8 && mark !== 0xcc) return [bytes.readUInt16BE(at + 7), bytes.readUInt16BE(at + 5)];
    at += 2 + bytes.readUInt16BE(at + 2);
  }
  return [0, 0];
}

/** Puts a browser in the place of the phone. `placeOf` says where in the page a file is found, and under which name. */
const phone = (placeOf) => ({
  name: 'phone',
  setup(build) {
    build.onResolve({ filter: /^react-native$/ }, () => ({ path: path.join(root, 'node_modules/react-native-web/dist/index.js') }));
    build.onResolve({ filter: /^react-native-webgpu$/ }, () => ({ path: path.join(here, 'browser/webgpu.tsx') }));
    // A script can look into the fight and let a bot play it, see browser/play.tsx. The game itself has no door for that.
    build.onLoad({ filter: /sim[/\\]battle\.ts$/ }, async (args) => {
      const code = await readFile(args.path, 'utf8');
      const own = code.replace('export function createBattle(', 'function makeBattle(');
      return { contents: `${own}\nexport const createBattle: typeof makeBattle = (...all) => ((globalThis as any).battle = makeBattle(...all));`, loader: 'ts', resolveDir: path.dirname(args.path) };
    });
    build.onLoad({ filter: ASSETS }, async (args) => {
      const bytes = await readFile(args.path);
      const type = path.extname(args.path).slice(1);
      const [width, height] = /png|jpe?g/.test(type) ? sizeOf(bytes) : [0, 0];
      const entry = { name: path.basename(args.path, `.${type}`), type, scales: [1], width, height, ...(await placeOf(args.path)) };
      return {
        contents: `const key = Symbol.for('react-native-web.AssetRegistry'); module.exports = (globalThis[key] ??= []).push(${JSON.stringify(entry)});`,
        loader: 'js',
        watchFiles: [args.path],
      };
    });
  },
});
/** What both the page for work and the written one are bundled with. */
const BUNDLE = {
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2022',
  jsx: 'automatic',
  conditions: ['wylnn-source'],
  define: { 'process.env.NODE_ENV': '"production"', __DEV__: 'false', global: 'globalThis' },
};

const PAGE = (entry) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, user-scalable=no">
<title>100 Men vs Gorilla</title>
<style>html,body,#root{margin:0;height:100%;background:#0d140c;overflow:hidden;touch-action:none;user-select:none}#root{display:flex}</style>
<div id="root"></div><script src="/${entry}.js"></script>`;

/** Serves the pages of `entries` (name to file). Every page load bundles the code again when it has changed. */
export async function serve({ port = 8090, entries = { play: path.join(here, 'browser/play.tsx') }, minify = false } = {}) {
  const bundle = await context({ ...BUNDLE, entryPoints: entries, outdir: path.join(root, 'node_modules/.cache/browser'), write: false, minify, sourcemap: minify ? false : 'inline', plugins: [phone((file) => ({ httpServerLocation: `/file${path.dirname(file)}` }))], logLevel: 'silent' });
  let last = null;
  const bundled = async () => {
    const made = await bundle.rebuild();
    last = new Map(made.outputFiles.map((file) => [`/${path.basename(file.path)}`, file.contents]));
    return last;
  };
  const server = createServer(async (request, answer) => {
    const url = new URL(request.url, 'http://localhost');
    const where = decodeURIComponent(url.pathname);
    try {
      if (where.startsWith('/file/')) {
        const file = path.normalize(where.slice(5));
        if (!file.startsWith(root + path.sep)) throw new Error('outside the game');
        answer.writeHead(200, { 'content-type': TYPES[path.extname(file).slice(1)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(await readFile(file));
        return;
      }
      if (where.endsWith('.js')) {
        const code = (last ?? (await bundled())).get(where);
        answer.writeHead(code ? 200 : 404, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' }).end(code ?? '');
        return;
      }
      const entry = where === '/' ? Object.keys(entries)[0] : where.slice(1);
      if (!(entry in entries)) {
        answer.writeHead(404).end();
        return;
      }
      await bundled();
      answer.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(PAGE(entry));
    } catch (error) {
      console.error(error.message);
      answer.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' }).end(String(error.message));
    }
  });
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
  return {
    url: `http://localhost:${server.address().port}`,
    build: bundled,
    async close() {
      server.close();
      server.closeAllConnections();
      await bundle.dispose();
    },
  };
}

/** Writes the game into a folder, with all its files beside it. Models become text, because not every place for web pages hands out a `.glb`. */
export async function write(folder) {
  const copied = async (file) => {
    const place = path.posix.join('files', path.relative(path.join(root, 'assets'), path.dirname(file)));
    const model = file.endsWith('.glb');
    await mkdir(path.join(folder, place), { recursive: true });
    if (model) await writeFile(path.join(folder, place, `${path.basename(file, '.glb')}.json`), JSON.stringify(await readFile(file, 'base64')));
    else await copyFile(file, path.join(folder, place, path.basename(file)));
    return { httpServerLocation: place, ...(model && { type: 'json' }) };
  };
  await mkdir(folder, { recursive: true });
  await build({ ...BUNDLE, entryPoints: [path.join(here, 'browser/site.tsx')], outfile: path.join(folder, 'game.js'), minify: true, legalComments: 'none', plugins: [phone(copied)], logLevel: 'warning' });
  for (const name of ['index.html', 'game.html']) await writeFile(path.join(folder, name), await readFile(path.join(here, 'browser/page', name)));
  await copyFile(path.join(root, 'assets/cover.jpg'), path.join(folder, 'cover.jpg'));
}

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2]) {
  await write(path.resolve(process.argv[2]));
  console.log(`The game is in ${path.resolve(process.argv[2])}`);
} else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { url } = await serve({ port: Number(process.env.PORT ?? 8090) });
  console.log(`The game runs at ${url}`);
  console.log('Keys: WASD or arrows run, J or space swipes, K slams, L grabs and throws, Shift charges, R roars, P pauses. The mouse works like a finger, and its right button turns the picture.');
}
