// The panels that passed their trial run (room/app-check.js), remembered on this device with what they ask to have photographed: opening an old chat does not try them again,
// which takes many times longer than drawing them. A new version of the app tries them once more (the engine or the blocks may have changed).
import { PRODUCT_VERSION } from '../../../data/version.js';

const KEY = 'noureon:panels-checked';
const KEPT = 200;

// (FNV-1a in two halves, with the length beside it: enough to tell programs of this size apart.)
function hashOf(text) {
  let one = 0x811c9dc5;
  let two = 0x01000193;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    one = Math.imul(one ^ code, 0x01000193) >>> 0;
    two = Math.imul(two ^ code, 0x811c9dc5) >>> 0;
  }
  return `${text.length}.${one.toString(36)}.${two.toString(36)}`;
}

export function createCheckedPanels({ storage = () => globalThis.localStorage, version = PRODUCT_VERSION } = {}) {
  let all = null;
  const load = () => {
    if (!all) {
      try { all = new Map(JSON.parse(storage().getItem(KEY) || '[]')); } catch { all = new Map(); }
    }
    return all;
  };
  const idOf = (code, language) => `${version}:${language}:${hashOf(code)}`;
  return {
    /** What a panel that passed before is opened with, or null when it has to be tried. */
    get: (code, language) => { const finds = load().get(idOf(code, language)); return finds ? { finds } : null; },
    add(code, language, finds) {
      const map = load();
      const id = idOf(code, language);
      map.delete(id);
      map.set(id, finds || []);
      while (map.size > KEPT) map.delete(map.keys().next().value);
      // (A device with no room or no storage tries its panels again, no more.)
      try { storage().setItem(KEY, JSON.stringify([...map])); } catch { /* kept for this visit only */ }
    }
  };
}
