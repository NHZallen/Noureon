// A new chat by pulling on at the end of a chat (Allen's recording, 2026-12-27; as in the app of ChatGPT): once the end is reached and the finger goes on, a ring grows out of the space above the message box and
// fills with the way of the finger. Full, it is a disc with the pen of "New chat": let go there, the new chat is open with the keyboard up. A finger that goes back takes the ring back, and nothing happens.
// Only where the last thing said is a finished answer. The page is not moved by it where the phone already gives way at the end (an iPhone); elsewhere the words are drawn up a little, as they would be there.

import './pull-new-chat.css';
import { i18n } from '../../../data/i18n/index.js';
import { typeInComposer } from '../composer/type-again.js';
import { html, raw } from '../dom/safe-html.js';
import { slidesForKeyboard } from '../motion/phone-slide.js';
import { endRoomOf } from '../motion/reader-scroll-guard.js';

/** The way of the finger (px) past the end before the ring shows, and until it is full. */
export const PULL_FROM = 24;
export const PULL_FULL = 260;
const RADIUS = 16;
const ROUND = 2 * Math.PI * RADIUS;
/** The ring stands in the middle of the room that opened under the last words, but never far from the message box. */
const MOST_REST = 28;
const HALF = 32;
const PEN = raw('<svg class="pn-pen" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.4 2.6a2.1 2.1 0 0 1 3 3L12.4 14.6l-4 1 1-4z"></path></svg>');

/** How far a page gives way at its end for a finger that has gone `way` px, as an iPhone does it. */
export const giveOf = (way, height) => (way > 0 ? (1 - 1 / ((way * 0.55) / height + 1)) * height : 0);
export const progressOf = (way) => Math.min(1, Math.max(0, (way - PULL_FROM) / (PULL_FULL - PULL_FROM)));

/** `container`: what scrolls, `list`: the messages in it, `box`: the message box; `canPull()`: the chat ends with a finished answer; `label()`: "New chat"; `startNewChat()`. Returns what ends it. */
export function startPullNewChat({ window, document, container, list, box, canPull, label, startNewChat }) {
  const root = document.createElement('div');
  root.className = 'pn';
  root.setAttribute('aria-hidden', 'true');
  root.innerHTML = html`<div class="pn-ring"><svg viewBox="0 0 40 40" fill="none" aria-hidden="true"><circle class="pn-track" cx="20" cy="20" r="${RADIUS}"></circle><circle class="pn-way" cx="20" cy="20" r="${RADIUS}" stroke-dasharray="${ROUND}" stroke-dashoffset="${ROUND}" transform="rotate(-90 20 20)"></circle></svg><div class="pn-disc">${PEN}</div></div><div class="pn-label"></div>`;
  const way = root.querySelector('.pn-way');
  const words = root.querySelector('.pn-label');
  container.after(root);
  const iphone = slidesForKeyboard(window);

  let pull = null;
  const place = () => {
    const edge = root.offsetParent?.getBoundingClientRect() || container.getBoundingClientRect();
    const top = box.getBoundingClientRect().top;
    const last = list.lastElementChild?.getBoundingClientRect().bottom ?? top;
    return { bottom: edge.bottom - top, rest: Math.min(MOST_REST, Math.max(0, top - last)), height: container.clientHeight || 600, moves: !iphone || container.scrollHeight <= container.clientHeight + 1 };
  };
  const draw = (far) => {
    const progress = progressOf(far);
    if (!pull.at) { if (!progress) return; pull.at = place(); words.textContent = label(); root.classList.remove('is-leaving'); root.style.bottom = `${pull.at.bottom}px`; }
    const give = giveOf(far, pull.at.height);
    root.style.opacity = String(Math.min(1, progress * 4));
    root.style.transform = `translate(-50%, ${-Math.max(8, (pull.at.rest + give) / 2 - HALF)}px) scale(${0.72 + 0.28 * progress})`;
    way.style.strokeDashoffset = String(ROUND * (1 - progress));
    if (pull.at.moves) { list.style.transition = 'none'; list.style.translate = far > 0 ? `0 ${-give}px` : ''; }
    const full = progress >= 1;
    if (full === pull.full) return;
    pull.full = full;
    root.classList.toggle('is-full', full);
    if (full) window.navigator.vibrate?.(8);
  };
  const leave = () => {
    const was = pull;
    pull = null;
    if (!was?.at) return;
    root.classList.add('is-leaving');
    root.classList.remove('is-full');
    root.style.opacity = '0';
    root.style.transform = 'translate(-50%, 0) scale(0.72)';
    way.style.strokeDashoffset = String(ROUND);
    if (was.at.moves) { list.style.transition = 'translate 0.32s cubic-bezier(0.23, 1, 0.32, 1)'; list.style.translate = ''; }
  };

  // (The spare range at the end is no part of the chat: it is given when the end is reached, also under a finger that is pulling.)
  const atEnd = () => container.scrollHeight - container.clientHeight - container.scrollTop <= endRoomOf(container) + 1;
  const start = (event) => {
    leave();
    const [touch] = event.touches;
    if (event.touches.length !== 1 || document.activeElement?.id === 'message-input' || !canPull()) return;
    pull = { x: touch.clientX, y: touch.clientY, from: atEnd() ? touch.clientY : null, known: false, at: null, full: false };
  };
  const move = (event) => {
    if (!pull) return;
    const [touch] = event.touches;
    if (event.touches.length !== 1) { leave(); return; }
    if (!pull.known) {
      const [x, y] = [Math.abs(touch.clientX - pull.x), Math.abs(touch.clientY - pull.y)];
      if (Math.max(x, y) < 8) return;
      // (A table that is pushed sideways is no pull.)
      if (x > y) { pull = null; return; }
      pull.known = true;
    }
    // A pull that has begun follows the finger alone, until the finger is back where it began: where the page does not give way at its end, a finger that goes back scrolls the chat at once.
    if (!atEnd() && !(pull.at && pull.from > touch.clientY)) { pull.from = null; if (pull.at) draw(0); return; }
    pull.from = Math.max(pull.from ?? touch.clientY, touch.clientY);
    draw(pull.from - touch.clientY);
  };
  const end = (event) => {
    const opens = event.type === 'touchend' && pull?.full;
    leave();
    if (!opens) return;
    // (The focus in the very touch: an iPhone raises its keyboard only then.)
    typeInComposer(document);
    void Promise.resolve(startNewChat()).then(() => { typeInComposer(document); });
  };
  const ears = [['touchstart', start], ['touchmove', move], ['touchend', end], ['touchcancel', end]];
  for (const [name, ear] of ears) container.addEventListener(name, ear, { passive: true });
  return () => { for (const [name, ear] of ears) container.removeEventListener(name, ear); root.remove(); };
}

/** The page's: the chat that is open, when it ends with an answer that is finished (one that is being written is not among its messages yet). */
export function installPullNewChat({ document, configAccess, dataStore, startNewChat, getCurrentConversationId }) {
  const [container, list, box] = ['#chat-container', '#message-list', '#input-bar-container .input-wrapper'].map((selector) => document.querySelector(selector));
  if (!container || !list || !box) return () => {};
  return startPullNewChat({
    window: document.defaultView, document, container, list, box, startNewChat: () => startNewChat({ keepSidebarOpen: false }),
    label: () => i18n[configAccess.getUiLanguage()]?.newChat || '',
    canPull: () => { const chat = dataStore.getConversations().find((one) => one.id === getCurrentConversationId()); return chat?.messages?.at(-1)?.role === 'model' && !chat.__astraPendingResponse; }
  });
}
