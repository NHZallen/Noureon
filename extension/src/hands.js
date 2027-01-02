// How the work is done on the page, so that the person can follow it: the arrow goes to a thing and then presses it, a field is pressed before anything is written in it, text comes as from a keyboard, a page slides
// and does not jump (Allen, 2027-01-03: text was there all at once and pages changed with nothing to be seen of it). The browser of the server works without this: there nothing waits for an eye.

const between = (from, to) => from + Math.random() * (to - from);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const STEP_MS = 24;
// A letter takes this long; a longer text is written faster, in two to three seconds, and then a few letters at a time.
const LETTER_MS = 35;
const TEXT_MS = 2500;
const MOST_STROKES = 90;
// What stands on the keys of a keyboard: with the shift key, and without.
const SHIFTED = { '!': '1', '@': '2', '#': '3', $: '4', '%': '5', '^': '6', '&': '7', '*': '8', '(': '9', ')': '0', _: '-', '+': '=', '{': '[', '}': ']', '|': '\\', ':': ';', '"': "'", '<': ',', '>': '.', '?': '/', '~': '`' };
const SIGNS = { '-': ['Minus', 189], '=': ['Equal', 187], '[': ['BracketLeft', 219], ']': ['BracketRight', 221], '\\': ['Backslash', 220], ';': ['Semicolon', 186], "'": ['Quote', 222], ',': ['Comma', 188], '.': ['Period', 190], '/': ['Slash', 191], '`': ['Backquote', 192], ' ': ['Space', 32] };

/** The key a letter is typed with, or null for one that stands on no key (it comes as from an input method). */
export function keyOf(letter) {
  const plain = SHIFTED[letter] || letter.toLowerCase();
  const [code, number] = /^[a-z]$/.test(plain) ? [`Key${plain.toUpperCase()}`, plain.toUpperCase().charCodeAt(0)] : /^[0-9]$/.test(plain) ? [`Digit${plain}`, plain.charCodeAt(0)] : SIGNS[plain] || [];
  return code ? { key: letter, code, windowsVirtualKeyCode: number, nativeVirtualKeyCode: number, ...(plain === letter ? {} : { modifiers: 8 }) } : null;
}

/** A text as it is typed: its letters (an emoji is one), or pieces of a few letters when it is long. */
export function strokesOf(text) {
  const letters = [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].map((one) => one.segment);
  const size = Math.ceil(letters.length / MOST_STROKES);
  return size < 2 ? letters : Array.from({ length: Math.ceil(letters.length / size) }, (_, at) => letters.slice(at * size, (at + 1) * size).join(''));
}

// Runs in the page. The thing comes to the middle of the window (always, or only when it is not in it), sliding; told when it stands still.
const SLIDE = `function (always) {
  const view = this.ownerDocument.defaultView;
  const at = () => this.getBoundingClientRect();
  const now = at();
  if (!always && now.top >= 0 && now.left >= 0 && now.bottom <= view.innerHeight && now.right <= view.innerWidth) return false;
  this.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
  return new Promise((resolve) => {
    let last = NaN; let still = 0; let left = 40;
    const look = () => { const top = at().top; still = top === last ? still + 1 : 0; last = top; if (still > 3 || (left -= 1) < 0) resolve(true); else setTimeout(look, 30); };
    look();
  });
}`;

/** `raw(tabId, method, params, sessionId?)` is one command; `draw(tabId, x, y, { press, way })` moves the arrow there in `way` ms; `isSeen(tabId)` whether the person has the tab in front of them. */
export function createHands({ raw, draw, isSeen }) {
  const places = new Map(); // tab -> where the arrow is
  async function move(tabId, { x, y }) {
    const from = places.get(tabId) || { x: x * 0.5, y: y * 0.5 };
    const far = Math.hypot(x - from.x, y - from.y);
    places.set(tabId, { x, y });
    const way = far < 2 ? 0 : Math.min(600, between(200, 260) + far * 0.35);
    await draw(tabId, x, y, { way });
    const steps = Math.floor(way / STEP_MS);
    const began = Date.now();
    for (let step = 1; step < steps; step += 1) {
      const part = step / steps;
      const eased = part * part * (3 - 2 * part);
      await raw(tabId, 'Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round(from.x + (x - from.x) * eased), y: Math.round(from.y + (y - from.y) * eased) });
      await wait(Math.max(0, began + step * STEP_MS - Date.now()));
    }
  }
  const hands = {
    /** What comes before one event of the mouse: the way there, a moment on the thing, the time a finger is down. */
    async mouse(tabId, params) {
      if (params.type === 'mouseMoved') return move(tabId, params);
      if (params.type === 'mousePressed') { await wait(between(90, 170)); await draw(tabId, params.x, params.y, { press: true, way: 0 }); }
      if (params.type === 'mouseReleased') await wait(between(50, 90));
      return undefined;
    },
    async type(tabId, text, sessionId) {
      const strokes = strokesOf(text);
      const pace = Math.min(LETTER_MS, TEXT_MS / strokes.length);
      for (const [at, stroke] of strokes.entries()) {
        if (at) await wait(between(pace * 0.6, pace * 1.4));
        const key = keyOf(stroke);
        if (!key) { await raw(tabId, 'Input.insertText', { text: stroke }, sessionId); continue; }
        await raw(tabId, 'Input.dispatchKeyEvent', { type: 'keyDown', text: stroke, unmodifiedText: stroke, ...key }, sessionId);
        await raw(tabId, 'Input.dispatchKeyEvent', { type: 'keyUp', ...key }, sessionId);
      }
      // (A moment before what comes next: the Enter key, the next field.)
      await wait(between(100, 200));
    },
    /** A thing slides into the window before it is worked. (A tab nobody looks at draws nothing: there it jumps.) */
    async show(tabId, objectId, sessionId, always = false) {
      if (!(await isSeen(tabId).catch(() => false))) return;
      await raw(tabId, 'Runtime.callFunctionOn', { objectId, functionDeclaration: SLIDE, arguments: [{ value: always }], awaitPromise: true, returnByValue: true }, sessionId).catch(() => {});
    },
    /** A field is gone to and pressed before it is written in. `point`: where it is in the window, when that is known. */
    async reach(tabId, objectId, sessionId, point = null) {
      let place = point;
      if (!place && !sessionId) {
        await hands.show(tabId, objectId, undefined, true);
        await raw(tabId, 'DOM.scrollIntoViewIfNeeded', { objectId }).catch(() => {});
        const [quad] = (await raw(tabId, 'DOM.getContentQuads', { objectId }).catch(() => ({}))).quads || [];
        if (quad) place = { x: (quad[0] + quad[4]) / 2, y: (quad[1] + quad[5]) / 2 };
      }
      if (!place) return;
      for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
        const params = { type, ...place, ...(type === 'mouseMoved' ? {} : { button: 'left', clickCount: 1 }) };
        await hands.mouse(tabId, params);
        await raw(tabId, 'Input.dispatchMouseEvent', params);
      }
      await wait(between(80, 150));
    },
    forget: (tabId) => places.delete(tabId)
  };
  return hands;
}
