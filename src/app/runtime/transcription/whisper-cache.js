// The Whisper models this browser keeps (whisper-browser.js): the library puts the files it fetched in the Cache API under its own name, each under the address it came from.
// Read and removed here without loading the library. Page only.

import { WHISPER_MODELS, WHISPER_SIZES } from './whisper-audio.js';

const CACHE_NAME = 'transformers-cache';
const sizeOfAddress = (url) => WHISPER_SIZES.find((size) => url.includes(`/${WHISPER_MODELS[size]}/`));

/** The kept models: [{ size, bytes }]. A model counts once one of its weights is kept; `bytes` adds what each kept file says of its length (0 when none says). */
export async function downloadedWhisperModels(storage = globalThis.caches) {
  if (!storage || !(await storage.has(CACHE_NAME))) return [];
  const cache = await storage.open(CACHE_NAME);
  const found = new Map();
  for (const request of await cache.keys()) {
    const size = sizeOfAddress(request.url);
    if (!size) continue;
    const entry = found.get(size) || { size, bytes: 0, weights: false };
    entry.bytes += Number((await cache.match(request))?.headers.get('content-length')) || 0;
    entry.weights ||= request.url.endsWith('.onnx');
    found.set(size, entry);
  }
  return WHISPER_SIZES.filter((size) => found.get(size)?.weights).map((size) => ({ size, bytes: found.get(size).bytes }));
}

/** Removes every kept file of one size. */
export async function removeWhisperModel(sizeToRemove, storage = globalThis.caches) {
  if (!storage || !(await storage.has(CACHE_NAME))) return;
  const cache = await storage.open(CACHE_NAME);
  for (const request of await cache.keys()) {
    if (sizeOfAddress(request.url) === sizeToRemove) await cache.delete(request);
  }
}
