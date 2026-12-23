// Gives the service worker of a build its own cache name: the mark is made from the files of the build, so it changes when they do and stays when they do not. Run by `npm run build`, after the pages are made.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function stampServiceWorker(worker, manifest, shell = '') {
  if (!worker.includes("'__BUILD_ID__'")) throw new Error('The service worker has no place for the mark of the build.');
  const id = createHash('sha256').update(manifest).update(shell).update(worker).digest('hex').slice(0, 12);
  return { id, worker: worker.replace("'__BUILD_ID__'", `'${id}'`) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { id, worker } = stampServiceWorker(readFileSync('dist/service-worker.js', 'utf8'), readFileSync('dist/build-manifest.json', 'utf8'), readFileSync('dist/index.html', 'utf8'));
  writeFileSync('dist/service-worker.js', worker);
  console.log(`Service worker of build ${id}`);
}
