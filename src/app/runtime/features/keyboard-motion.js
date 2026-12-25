// What keeps the chat in its place while a phone's keyboard comes, stays and goes (viewport-lock.js decides when).
//   hold() / keep()  the thing that is being typed in (or the text in the middle of the chat) stays where it is when the text above it gets another height: parts of an answer are as tall
//                    as a share of the screen, and Chrome on iPhone gives the page another screen height while its keyboard is up (94 px of jump, Allen's recording, 2026-12-25).
//   makeRoom() / takeRoom()  the phone has slid the page, so the top of the chat stands above the screen: it gets that much room above its first message, so that all of it can still be
//                    scrolled into view (and a message just sent stops at the top of what is seen: send-anchor.js reads the scroll padding). Nothing on the screen moves with it, except that
//                    a chat too short to reach into what is left comes down into view.

export const KEYBOARD_MS = 220;
/** The curve of the keyboard of an iPhone. */
export const KEYBOARD_CURVE = 'cubic-bezier(0.32, 0.72, 0, 1)';
const COMPOSER = 'input-bar-container';
/** This much of the messages in view is enough: they are left where the phone has put them. */
const ENOUGH = 96;
const GAP = 16;

/** One movement of an element, in the time and on the curve of the keyboard; none for someone who asked for less motion. */
export const playOn = (win, element, frames) => {
  if (typeof element.animate !== 'function' || win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return;
  element.animate(frames, { duration: KEYBOARD_MS, easing: KEYBOARD_CURVE });
};

export function createKeyboardMotion(win, doc) {
  const byId = (id) => doc.getElementById?.(id) || null;
  const chat = () => byId('chat-container');
  const messages = () => byId('message-list');
  const play = (element, frames) => playOn(win, element, frames);
  // Where the seen part of the page starts, in the measures of getBoundingClientRect: that takes off how far the page is scrolled, but not how far the part that is seen has moved over it.
  const seenTop = () => (Number(win.visualViewport?.offsetTop) || 0) - (Number(win.scrollY) || 0);

  // The place that is held: an element of the chat, how far down the text of the chat it is (whatever the chat is scrolled to), and where the chat was scrolled to then.
  let held = null;
  const placeOf = (element) => element.getBoundingClientRect().top - messages().getBoundingClientRect().top;
  const hold = (typedIn) => {
    const box = messages();
    held = null;
    if (!box) return;
    let element = typedIn && box.contains(typedIn) ? typedIn : null;
    if (!element) {
      // (The middle of what is seen of the chat: its top may stand above the screen.)
      const area = chat().getBoundingClientRect();
      const middle = doc.elementFromPoint?.(area.left + area.width / 2, (Math.max(seenTop(), area.top) + area.top + area.height) / 2);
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
  const letGo = () => { held = null; };

  // The room that is there, how far the messages really stand down for it (a margin takes in the one before it), and how far they were brought down into view.
  let room = 0;
  let given = 0;
  let broughtDown = 0;
  /** Returns how far the messages went down in the chat with it. */
  const setRoom = (px) => {
    const box = chat();
    const place = () => messages().getBoundingClientRect().top + box.scrollTop;
    const was = place();
    box.style.scrollPaddingTop = '';
    if (px) box.style.scrollPaddingTop = `${(Number.parseFloat(win.getComputedStyle?.(box)?.scrollPaddingTop) || 0) + px}px`;
    messages().style.marginTop = px ? `${px}px` : '';
    room = px;
    // (chat-scroll-lifecycle.js: the room below a message just sent and the button that goes to the end count with it.)
    box.dispatchEvent(new win.Event('chatroomchange'));
    const went = place() - was;
    given += went;
    return went;
  };
  /** How far the messages are to come down to be seen, when next to nothing of them is: to where they stand with no keyboard, or until their end stands above the box. */
  const missing = (slid) => {
    const last = messages().lastElementChild?.getBoundingClientRect();
    const foot = byId(COMPOSER)?.getBoundingClientRect().top || 0;
    return last?.height && last.bottom - seenTop() < ENOUGH ? Math.max(0, Math.min(slid, foot - GAP - last.bottom)) : 0;
  };
  const makeRoom = (slid) => {
    const px = Math.round(slid);
    const box = chat();
    if (!box || !messages() || Math.abs(px - room) < 2) return;
    const top = box.scrollTop;
    const stood = messages().getBoundingClientRect().top;
    broughtDown = missing(px);
    box.scrollTop = Math.max(0, top + setRoom(px) - broughtDown);
    const moved = Math.round(messages().getBoundingClientRect().top - stood);
    if (Math.abs(moved) > 1) play(messages(), [{ transform: `translateY(${-moved}px)` }, { transform: 'translateY(0)' }]);
  };
  /** The room is not needed any more. A chat that shows some of it (it is short, or was scrolled to its top) cannot stay where it is: its messages come in again at their own place. */
  const showsRoom = () => Boolean(room && chat() && chat().scrollTop < given - 1);
  const takeRoom = () => {
    const box = chat();
    if (!room || !box || !messages()) return;
    const shown = showsRoom();
    const top = box.scrollTop;
    letGo();
    box.scrollTop = Math.max(0, top + setRoom(0) + (shown ? broughtDown : 0));
    if (shown) play(messages(), [{ opacity: 0 }, { opacity: 1 }]);
  };

  return {
    hold,
    keep,
    letGo,
    makeRoom,
    takeRoom,
    showsRoom,
    /** What is typed in is in the chat (not in a panel laid over it, which looks after itself), or is the chat's own box. */
    inChat: (element) => Boolean(element?.closest?.('#chat-workspace')),
    inComposer: (element) => Boolean(element?.closest?.(`#chat-workspace #${COMPOSER}`))
  };
}
