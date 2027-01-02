// Builds the browser extension (extension/) into dist-extension/<name>/, ready to be loaded by hand ("Load unpacked") or zipped.
//   node scripts/build-extension.mjs [--site https://noureon.com] [--api https://api.noureon.com] [--name Noureon] [--out dist-extension/noureon] [--try]
// `--site` is the Noureon the panel shows; `--try` leaves the handles the browser tests use.
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const option = (name, fallback) => { const at = process.argv.indexOf(`--${name}`); return at > 0 ? process.argv[at + 1] : fallback; };

export async function buildExtension({ site = 'https://noureon.com', api = 'https://api.noureon.com', name = '', out = path.join(root, 'dist-extension', 'noureon'), forTests = false } = {}) {
  const origin = new URL(site).origin;
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  for (const entry of ['worker', 'panel']) {
    await build({
      configFile: false, root, logLevel: 'warn', publicDir: false,
      define: { __SITE__: JSON.stringify(origin), __TRY__: JSON.stringify(forTests) },
      // The actions shared with the browser of the server can also be run as a program of Node: that end of them is never reached here.
      resolve: { alias: { 'node:url': path.join(root, 'extension/src/no-node.js') } },
      build: { outDir: out, emptyOutDir: false, target: 'chrome125', minify: false, lib: { entry: path.join(root, `extension/src/${entry}.js`), formats: ['es'], fileName: () => `${entry}.js` } }
    });
  }
  await cp(path.join(root, 'extension/static'), out, { recursive: true });
  const manifest = JSON.parse(await readFile(path.join(root, 'extension/manifest.json'), 'utf8'));
  // The site it shows (with its cookies) and the server it listens to.
  // (Every other site: only for the small picture of the page beside the panel. What is read and done goes through the debugger.)
  manifest.host_permissions = [...new Set([origin, new URL(api).origin])].map((address) => `${address.replace(/:\d+$/, '')}/*`).concat('<all_urls>');
  if (name) manifest.name = name;
  await writeFile(path.join(out, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = await buildExtension({ site: option('site', undefined), api: option('api', undefined), name: option('name', undefined), out: option('out', undefined) && path.resolve(option('out')), forTests: process.argv.includes('--try') });
  console.log(out);
}
