// What keeps the chat from jumping when a phone's keyboard comes and goes (viewport-lock.js decides what changes and when).
//   carry(change)   makes a change of the page's measures and lets what it moved glide there from where it stood on the screen: the box, the button that goes to the end, the messages.
//   hold() / keep() the thing that is being typed in (or the text in the middle of the chat) stays where it is in the chat when the text above it gets another height: parts of an answer
//                   are as tall as a share of the screen, and Chrome on iPhone gives the page another screen height while its keyboard is up (94 px of jump, Allen's recording, 2026-12-25).

const GLIDE_MS = 220;
/** The curve of the keyboard of an iPhone. */
const GLIDE_CURVE = 'cubic-bezier(0.32, 0.72, 0, 1)';
const COMPOSER = 'input-bar-container';

export function createKeyboardMotion(win, doc) {
  const byId = (id) => doc.getElementById?.(id) || null;
  const chat = () => byId('chat-container');
  const messages = () => byId('message-list');
  const still = () => Boolean(win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
  const inPage = (element) => element.getBoundingClientRect().top + (Number(win.scrollY) || 0);

  const running = new Map();
  const glide = (element, from) => {
    if (Math.abs(from) < 1 || still() || typeof element.animate !== 'function') return;
    running.set(element, element.animate([{ transform: `translateY(${from}px)` }, { transform: 'translateY(0)' }], { duration: GLIDE_MS, easing: GLIDE_CURVE }));
  };

  /** `pageTop`: how far the page is slid under the screen before the change; `after`: and after it. */
  const carry = (change, { pageTop, after = pageTop }) => {
    const parts = [byId(COMPOSER), byId('scroll-to-bottom-btn'), messages()].filter(Boolean).map((element) => ({ element, stood: inPage(element) - pageTop }));
    // (One that still glides goes on from where it is.)
    for (const { element } of parts) running.get(element)?.cancel?.();
    change();
    for (const { element, stood } of parts) glide(element, stood - (inPage(element) - after));
  };

  // The place that is held: an element of the chat, how far down the text of the chat it is (whatever the chat is scrolled to, also while it glides), and where the chat was scrolled to then.
  let held = null;
  const placeOf = (element) => element.getBoundingClientRect().top - messages().getBoundingClientRect().top;
  const hold = (typedIn) => {
    const box = messages();
    held = null;
    if (!box) return;
    let element = typedIn && box.contains(typedIn) ? typedIn : null;
    if (!element) {
      const area = chat().getBoundingClientRect();
      const middle = doc.elementFromPoint?.(area.left + area.width / 2, area.top + area.height / 2);
      element = middle && middle !== box && box.contains(middle) ? middle : null;
    }
    if (element) held = { element, place: placeOf(element), top: chat().scrollTop };
  };
  const keep = () => {
    const box = chat();
    if (!held || !box || !messages() || !held.element.isConnected) return;
    const place = placeOf(held.element);
    const moved = place - held.place;
    // (From where the chat was, not from where it is: a chat at its end has been moved by the browser already.)
    if (Math.abs(moved) >= 1) box.scrollTop = held.top + moved;
    held.place = place;
    held.top = box.scrollTop;
  };

  return {
    carry,
    hold,
    keep,
    letGo: () => { held = null; },
    /** What is typed in is in the chat (not in a panel laid over it, which looks after itself), or is the chat's own box. */
    inChat: (element) => Boolean(element?.closest?.('#chat-workspace')),
    inComposer: (element) => Boolean(element?.closest?.(`#chat-workspace #${COMPOSER}`)),
    /** The text of the chat goes on standing where it does while `change` puts the page under it back by `px`; a chat that was at its end stays there. */
    withText: (change, px) => {
      const box = chat();
      const atEnd = box ? box.scrollHeight - box.scrollTop - box.clientHeight <= 8 : false;
      const top = box?.scrollTop || 0;
      change();
      if (box) box.scrollTop = atEnd && top > 0 ? box.scrollHeight : top + px;
    },
    /** The bar at the top of the chat comes back into view. */
    showHeader: () => {
      const header = doc.querySelector?.('#chat-workspace > header');
      if (header && !still() && typeof header.animate === 'function') header.animate([{ opacity: 0 }, { opacity: 1 }], { duration: GLIDE_MS, easing: 'ease-out' });
    }
  };
}
