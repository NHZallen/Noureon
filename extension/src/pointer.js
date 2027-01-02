// The pointer of the model on the page: an arrow that goes where it clicks, so that the person sees what is being done. It lives in a world of its own beside the scripts of the page, takes no click, and is
// gone with the task.

const WORLD = 'noureon-pointer';
// How long the arrow is on its way; a click waits for it only where the person can see it.
const WAY_MS = 220;

// Runs in the page. (A single host element with a closed shadow root: the styles of the page do not reach it, and its own do not reach the page.)
function draw(x, y, press, way) {
  const own = (globalThis.noureonPointer ||= (() => {
    const host = document.createElement('div');
    host.setAttribute('aria-hidden', 'true');
    host.setAttribute('data-noureon-pointer', '');
    host.style.cssText = 'all:initial;position:fixed;left:0;top:0;width:0;height:0;z-index:2147483647;pointer-events:none';
    const root = host.attachShadow({ mode: 'closed' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(`.arrow{position:absolute;left:0;top:0;width:26px;height:26px;opacity:0;transition:transform ${way}ms cubic-bezier(.45,.05,.25,1),opacity .2s}
      svg{display:block;width:26px;height:26px;fill:#111;stroke:#fff;stroke-width:1.6;filter:drop-shadow(0 2px 4px rgba(0,0,0,.35))}
      .ring{position:absolute;left:-10px;top:-10px;width:28px;height:28px;box-sizing:border-box;border-radius:50%;border:2px solid #111;opacity:0}`);
    root.adoptedStyleSheets = [sheet];
    const arrow = document.createElement('div');
    arrow.className = 'arrow';
    const space = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(space, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    const shape = document.createElementNS(space, 'path');
    shape.setAttribute('d', 'M4 3.2 19.6 10.6 12.9 12.9 10.6 19.6Z');
    shape.setAttribute('stroke-linejoin', 'round');
    svg.append(shape);
    const ring = document.createElement('div');
    ring.className = 'ring';
    arrow.append(ring, svg);
    root.append(arrow);
    return { host, arrow, ring };
  })());
  if (!own.host.isConnected) document.documentElement.append(own.host);
  own.arrow.style.transform = `translate(${x - 4}px, ${y - 3}px)`;
  own.arrow.style.opacity = '1';
  if (press) own.ring.animate([{ opacity: 0.9, transform: 'scale(.4)' }, { opacity: 0, transform: 'scale(1.6)' }], { duration: 450, easing: 'ease-out' });
}

// Runs in the page, in any world of the extension: the elements are the same in all of them.
function sweep() { document.querySelectorAll('[data-noureon-pointer]').forEach((host) => host.remove()); }

/**
 * `run(tabId, method, params)` is one command of the debugger; `isSeen(tabId)` whether the person has the tab in front of them. `inject(tabId, func)` runs something in the page without the debugger: with
 * Cancel in the bar of Chrome the person takes the debugger away, and the arrow has to go all the same (Allen, 2027-01-03).
 */
export function createPointer({ run, isSeen, inject }) {
  const worlds = new Map(); // tab -> the number of its world (gone when the page changes)
  async function evaluate(tabId, expression) {
    for (let tries = 0; tries < 2; tries += 1) {
      if (!worlds.has(tabId)) {
        const { frameTree } = await run(tabId, 'Page.getFrameTree');
        worlds.set(tabId, (await run(tabId, 'Page.createIsolatedWorld', { frameId: frameTree.frame.id, worldName: WORLD })).executionContextId);
      }
      try { return await run(tabId, 'Runtime.evaluate', { expression, contextId: worlds.get(tabId) }); } catch { worlds.delete(tabId); }
    }
    return null;
  }
  return {
    async mouse(tabId, { type, x, y }) {
      if (type !== 'mouseMoved' && type !== 'mousePressed') return;
      try {
        await evaluate(tabId, `(${draw})(${Number(x)}, ${Number(y)}, ${type === 'mousePressed'}, ${WAY_MS})`);
        if (type === 'mouseMoved' && await isSeen(tabId)) await new Promise((resolve) => setTimeout(resolve, WAY_MS));
      } catch { /* the arrow is only to be looked at */ }
    },
    /** The arrow goes from a page. (Not waited for: a page that does not answer does not hold the end of the work.) */
    gone(tabId) {
      worlds.delete(tabId);
      void Promise.resolve(inject(tabId, sweep)).catch(() => {});
    }
  };
}
