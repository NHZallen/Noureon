// Opens a database of this device. A browser sometimes does not answer at all: on an iPhone, after it has ended the page and loaded it again, `indexedDB.open` told neither success nor error, and
// the page stood at "preparing the workspace" for good (Allen's recording of 15:20, 2026-12-25). So one that is silent is asked again (and `databases()` is called in between, which is known
// to wake Safari's storage up); whichever request answers first is used, also a late one. When all of them stay silent it is an error that says so.

const WAIT_MS = 1500;
const TRIES = 6;

export class StorageSilentError extends Error {
  constructor(name) {
    super(`The storage of this device does not answer (${name}).`);
    this.name = 'StorageSilentError';
    this.code = 'storage-silent';
  }
}

/** `upgrade(database, event)` makes the stores the first time. */
export function openDatabase(factory, name, version, { upgrade = () => {}, waitMs = WAIT_MS, tries = TRIES } = {}) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let left = tries;
    let timer = 0;
    const end = (tell, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      tell(value);
    };
    const ask = () => {
      left -= 1;
      timer = setTimeout(() => {
        if (settled) return;
        if (left <= 0) {
          end(reject, new StorageSilentError(name));
          return;
        }
        try { Promise.resolve(factory.databases?.()).catch(() => {}); } catch { /* only to wake it up */ }
        ask();
      }, waitMs);
      try {
        const request = factory.open(name, version);
        request.onupgradeneeded = (event) => upgrade(event?.target?.result ?? request.result, event);
        request.onsuccess = (event) => {
          const database = event?.target?.result ?? request.result;
          if (settled) database?.close?.();
          else end(resolve, database);
        };
        request.onerror = (event) => end(reject, event?.target?.error || request.error || new Error('IndexedDB could not be opened'));
      } catch (error) {
        end(reject, error);
      }
    };
    ask();
  });
}

/** The first thing read from a database just opened: the same silence can come here. `read()` gives a promise; resolves to { silent: true } when nothing answered in time. */
export function answerOrSilence(read, waitMs = WAIT_MS) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve({ silent: true }), waitMs);
    read().then((value) => { clearTimeout(timer); resolve({ value }); }, (error) => { clearTimeout(timer); reject(error); });
  });
}
