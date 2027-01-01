// Numbers of a real phone, for a list that does not follow the finger (NOU-283): the address with `?meter=1` shows them in a corner, for a screenshot. Nothing is kept and nothing is sent.
//
// chat: how far the chat is scrolled and can be, the room kept at its end (send-anchor.js, reader-scroll-guard.js), and what stands under its last message: for a screen of nothing below a reply.
//
// busy: the longest times nothing else could run, and when they began (ms since the page began). touch: how long a touch waited until the page heard of it, whether the phone waited for the page's answer (`held`),
// and how long after the finger began to move the list did. Behind a long time stand the steps of the sync that began in it, or the one before it (steps.js).

import { listenToSteps } from './steps.js';

const LONG_MS = 60;
const NAMED_MS = 150;
const SHOWN = 8;

export function startTouchMeter(win = window, doc = document) {
  const box = doc.createElement('pre');
  box.style.cssText = 'position:fixed;right:4px;bottom:84px;z-index:99999;margin:0;padding:6px 8px;max-width:72vw;border-radius:8px;border:1px solid var(--border-color);background:var(--modal-bg);color:var(--text-primary);font:11px/1.35 ui-monospace,monospace;white-space:pre-wrap;pointer-events:none';
  const now = () => win.performance.now();
  const busy = [];
  const touches = [];
  const steps = [];
  listenToSteps((name) => { steps.push([now(), name]); });
  const during = (at, length) => {
    const inside = steps.filter(([when]) => when >= at && when <= at + length);
    return (inside.length ? inside : steps.filter(([when]) => when < at).slice(-1)).map(([, name]) => name).join(',');
  };
  const chatLine = () => {
    const chat = doc.querySelector('#chat-container');
    const list = doc.querySelector('#message-list');
    const last = list?.lastElementChild;
    if (!chat || !last) return '';
    const px = (value) => Math.round(Number.parseFloat(value) || 0);
    const style = win.getComputedStyle(chat);
    return `chat ${px(chat.scrollTop)}/${chat.scrollHeight - chat.clientHeight} h ${chat.clientHeight} pad ${px(style.paddingTop)},${px(style.paddingBottom)}\nroom ${px(list.style.getPropertyValue('--send-room'))} end ${px(chat.style.getPropertyValue('--end-room'))} lift ${px(list.style.marginTop)}\nlist ${list.offsetHeight} last ${last.offsetHeight} at ${px(last.getBoundingClientRect().bottom - chat.getBoundingClientRect().top)}\n`;
  };
  const draw = () => {
    const longest = [...busy].sort((a, b) => b[1] - a[1]).slice(0, SHOWN).sort((a, b) => a[0] - b[0]);
    box.textContent = `${chatLine()}busy ${busy.reduce((sum, [, length]) => sum + length, 0)}\n${longest.map(([at, length]) => `${at}+${length}${length >= NAMED_MS && during(at, length) ? `(${during(at, length)})` : ''}`).join(' ')}\n${touches.slice(-SHOWN).map((one) => `touch ${one.at} wait ${one.wait}${one.held ? ' held' : ''}${one.moved === null ? '' : ` moved ${one.moved}`}`).join('\n')}`;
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
  win.setInterval(draw, 500);
  doc.body.append(box);
  draw();
}
