// Numbers of a real phone, for a list that does not follow the finger (NOU-283): the address with `?meter=1` shows them in a corner, for a screenshot. Nothing is kept and nothing is sent.
//
// busy: the longest times nothing else could run, and when they began (ms since the page began). touch: how long a touch waited until the page heard of it, whether the phone waited for the page's answer (`held`),
// and how long after the finger began to move the list did.

const LONG_MS = 60;
const SHOWN = 8;

export function startTouchMeter(win = window, doc = document) {
  const box = doc.createElement('pre');
  box.style.cssText = 'position:fixed;right:4px;bottom:84px;z-index:99999;margin:0;padding:6px 8px;max-width:72vw;border-radius:8px;border:1px solid var(--border-color);background:var(--modal-bg);color:var(--text-primary);font:11px/1.35 ui-monospace,monospace;white-space:pre-wrap;pointer-events:none';
  const now = () => win.performance.now();
  const busy = [];
  const touches = [];
  const draw = () => {
    const longest = [...busy].sort((a, b) => b[1] - a[1]).slice(0, SHOWN).sort((a, b) => a[0] - b[0]);
    box.textContent = `busy ${busy.reduce((sum, [, length]) => sum + length, 0)}\n${longest.map(([at, length]) => `${at}+${length}`).join(' ')}\n${touches.slice(-SHOWN).map((one) => `touch ${one.at} wait ${one.wait}${one.held ? ' held' : ''}${one.moved === null ? '' : ` moved ${one.moved}`}`).join('\n')}`;
  };
  let last = now();
  win.setInterval(() => {
    const at = now();
    if (at - last > LONG_MS) { busy.push([Math.round(last), Math.round(at - last)]); draw(); }
    last = at;
  }, 16);
  let finger = null;
  const heard = (event) => {
    if (event.type === 'touchstart') {
      finger = { at: Math.round(event.timeStamp), wait: 0, held: false, moved: null, began: 0 };
      touches.push(finger);
    }
    if (!finger) return;
    if (event.type === 'touchmove') finger.began ||= event.timeStamp;
    finger.wait = Math.max(finger.wait, Math.round(now() - event.timeStamp));
    finger.held ||= event.cancelable;
    draw();
  };
  for (const type of ['touchstart', 'touchmove']) win.addEventListener(type, heard, { capture: true, passive: true });
  doc.addEventListener('scroll', () => { if (finger?.began && finger.moved === null) { finger.moved = Math.round(now() - finger.began); draw(); } }, { capture: true, passive: true });
  doc.body.append(box);
  draw();
}
