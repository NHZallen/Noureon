// A save that cannot be made now: another tab, frozen by the phone, still has the storage of this device. The browser makes the save by itself as soon as that tab wakes up or is closed; what must not happen is
// that everything that waits for a save (sending a message, renaming a chat) stands still until then.

const HELD_MS = 6000;

/** Wraps `save`: its promise ends with the save, or after `ms` without it; `onHeld` is told then, once until a save gets through again. */
export function goOnWhenHeld(save, { onHeld = () => {}, ms = HELD_MS, logger = console } = {}) {
  let told = false;
  return (...args) => new Promise((resolve, reject) => {
    let gone = false;
    const timer = setTimeout(() => {
      gone = true;
      if (!told) { told = true; onHeld(); }
      resolve();
    }, ms);
    save(...args).then((value) => {
      clearTimeout(timer);
      told = false;
      resolve(value);
    }, (error) => {
      clearTimeout(timer);
      if (gone) logger.warn?.('A save that had to wait could not be made.', error);
      else reject(error);
    });
  });
}
