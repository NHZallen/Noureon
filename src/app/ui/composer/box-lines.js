// The message box of a phone is one line while nothing is typed and two rows while it is typed in (mobile-composer-layout.css says when). By style alone it went from one to the other between two
// pictures; here it goes the way the reference app has it (Allen's recordings, 2026-12-25): its foot stays where it is and its top moves, the words that ask slide between the middle of the line and
// the start of the first row, the model's name fades in and out, and a chat that stands at its end moves along.
//
// The box has its new shape at once: a phone looks where it stands at the very moment it is typed in, and the chat is laid out once, not at every picture. What is seen is played from the shape it
// had (the height, with a margin that takes up the difference, so that nothing outside the box changes with it). Loaded with the phone part of the model picker.

import { KEYBOARD_CURVE } from '../../runtime/features/keyboard-motion.js';

const OPEN_MS = 300;
const CLOSE_MS = 280;
/** (The page is not shown while an iPhone begins to take its keyboard away: a movement that began at once would be half over when it is first seen.) */
const CLOSE_DELAY_MS = 60;
const TOOLS = '#file-input-container, .voice-mic, #submit-btn';

export function installBoxLines({ window: win, document: doc, wrapper }) {
  const input = doc.getElementById('message-input');
  if (!wrapper || !input || typeof win.ResizeObserver !== 'function' || typeof wrapper.animate !== 'function') return () => {};
  const phone = win.matchMedia('(max-width: 768px)');
  const still = win.matchMedia('(prefers-reduced-motion: reduce)');
  // The voice row is a shape of its own, with its own movement (ui/voice/voice-input.js).
  const shapeNow = () => {
    if (!phone.matches || wrapper.dataset.voice !== undefined || wrapper.dataset.voiceMoving !== undefined) return null;
    return win.getComputedStyle(wrapper).getPropertyValue('--box-line').trim() === '1' ? 'line' : 'rows';
  };

  let pen = null;
  const wordsWide = (style) => {
    pen ||= doc.createElement('canvas').getContext('2d');
    pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    return pen.measureText(input.dataset.placeholder || '').width;
  };
  /** Where all of it stands, from the left end and the foot of the box. */
  const read = (shape) => {
    const box = wrapper.getBoundingClientRect();
    const place = (element) => {
      const rect = element?.getBoundingClientRect();
      return rect?.width ? { x: rect.left - box.left, y: box.bottom - rect.bottom } : null;
    };
    const tools = new Map([...wrapper.querySelectorAll(TOOLS)].map((element) => [element, place(element)]));
    let words = null;
    if (!input.childNodes.length) {
      const style = win.getComputedStyle(input);
      const rect = input.getBoundingClientRect();
      const room = rect.width - Number.parseFloat(style.paddingLeft) - Number.parseFloat(style.paddingRight);
      const centred = shape === 'line' ? Math.max(0, (room - wordsWide(style)) / 2) : 0;
      words = { x: rect.left - box.left + centred, y: box.bottom - rect.top };
    }
    const model = place(wrapper.querySelector('#model-picker-btn'));
    // (How wide it may be: its name changes without the box changing.)
    if (model) model.room = wrapper.querySelector('#submit-btn, .voice-mic') ? box.width - model.x - 56 : box.width - model.x;
    return { height: box.height, tools, words, model };
  };

  // Where the chat was scrolled to before the box changed: how far its words went with it is measured, not guessed. A chat at its end is scrolled along as the box is typed in
  // (keyboard-motion.js, `followEnd`) and moved by the browser as the box gets lower, and both are told before the box is seen to have changed: so it is kept at what changes the box.
  const CHANGES = ['focusin', 'focusout', 'pointerdown'];
  const chatNow = () => (wrapper.closest('#chat-workspace') ? doc.getElementById('chat-container') : null);
  let chatTop = 0;
  let kept = null;
  const onScroll = (event) => { if (event.target?.id === 'chat-container') chatTop = event.target.scrollTop; };
  const keep = () => { kept = { top: chatTop, at: win.performance.now() }; };

  const seen = { line: null, rows: null };
  let shape = null;
  let move = null;

  const settle = () => {
    if (!move) return;
    const { animations, undo } = move;
    move = null;
    for (const animation of animations) animation.cancel();
    for (const step of undo) step();
    delete wrapper.dataset.boxMoving;
  };

  const play = (to, before) => {
    // Called back halfway: from where it stands now.
    const stood = move ? wrapper.getBoundingClientRect().height : before.height;
    settle();
    // (The mark goes on first: the box is measured as it will be, with nothing of it on its way.)
    wrapper.dataset.boxMoving = to;
    const after = read(to);
    seen[to] = after;
    // (How much of the way there is to go.)
    const between = before.height - after.height;
    const part = between ? Math.min(1, Math.max(0, (stood - after.height) / between)) : 0;
    const grown = (after.height - before.height) * part;
    const opens = to === 'rows';
    const timing = { duration: opens ? OPEN_MS : CLOSE_MS, delay: opens ? 0 : CLOSE_DELAY_MS, easing: KEYBOARD_CURVE, fill: 'backwards' };
    const mine = { to, animations: [], undo: [] };
    move = mine;
    const run = (element, frames, more = {}) => {
      const animation = element.animate(frames, { ...timing, ...more });
      mine.animations.push(animation);
      return animation;
    };

    const box = run(wrapper, [{ height: `${after.height - grown}px`, marginTop: `${grown}px` }, { height: `${after.height}px`, marginTop: '0px' }]);
    if (before.words && after.words) {
      const x = (before.words.x - after.words.x) * part;
      const y = (after.words.y - before.words.y) * part;
      run(input, [{ transform: `translate(${x}px, ${y}px)` }, { transform: 'translate(0, 0)' }], { pseudoElement: '::before' });
    }
    // (`translate`, not `transform`: that one is held at none for every button, settings.css.)
    for (const [element, place] of after.tools) {
      const was = before.tools.get(element);
      if (place && was && Math.abs(was.y - place.y) > 0.5) run(element, [{ translate: `0 ${(place.y - was.y) * part}px` }, { translate: '0 0' }]);
    }

    // The model's name comes with the second row, and stays for a moment when the row has gone.
    const model = wrapper.querySelector('#model-picker-btn');
    if (opens && after.model && !before.model) run(model, [{ opacity: 0 }, { opacity: 1 }], { delay: 50, duration: 220, easing: 'ease-out' });
    if (!opens && before.model && model) {
      const ghost = model.cloneNode(true);
      ghost.removeAttribute('id');
      ghost.setAttribute('aria-hidden', 'true');
      ghost.classList.add('box-ghost');
      // (Its place is counted from the foot of the box, where #model-council-control lies while the box is one line: mobile-composer-layout.css.)
      ghost.style.cssText = `display: inline-flex !important; left: ${before.model.x}px; bottom: ${before.model.y}px; max-width: ${before.model.room}px !important`;
      wrapper.querySelector('#model-council-control').append(ghost);
      mine.undo.push(() => ghost.remove());
      run(ghost, [{ opacity: part }, { opacity: 0 }], { delay: 0, duration: 120, easing: 'ease-out', fill: 'both' });
    }

    // The chat has another height above the box, and may have been scrolled with it: its words go there from where they stood. The strip the box has not reached yet still shows the chat.
    const chat = chatNow();
    const messages = doc.getElementById('message-list');
    if (chat && messages) {
      const went = (chat.scrollTop - (kept && win.performance.now() - kept.at < 200 ? kept.top : chatTop)) * part;
      kept = null;
      chatTop = chat.scrollTop;
      if (grown > 0) {
        // (Both at once: laid out with one and not the other, a chat at its end would lose its place.)
        const foot = (Number.parseFloat(win.getComputedStyle(chat).paddingBottom) || 0) + grown;
        Object.assign(chat.style, { marginBottom: `${-grown}px`, paddingBottom: `${foot}px` });
        mine.undo.push(() => Object.assign(chat.style, { marginBottom: '', paddingBottom: '' }));
      }
      if (Math.abs(went) > 1 && Math.abs(went) <= Math.abs(grown) + 60) run(messages, [{ transform: `translateY(${went}px)` }, { transform: 'translateY(0)' }]);
    }

    const done = () => {
      if (move !== mine) return;
      settle();
      watch();
    };
    box.finished.then(done, () => {});
    // Called back while it is on its way (nothing tells of it: its height is the movement's now).
    const look = () => {
      if (move !== mine) return;
      const now = shapeNow();
      if (now === to) win.requestAnimationFrame(look);
      else turn(now);
    };
    win.requestAnimationFrame(look);
  };

  const turn = (now) => {
    const was = shape;
    shape = now;
    if (!now || !was || now === was || !seen[was] || still.matches) {
      settle();
      if (now) seen[now] = read(now);
      return false;
    }
    play(now, seen[was]);
    return true;
  };

  // (Not watched while it moves: its height then changes at every picture.)
  const observer = new win.ResizeObserver(() => {
    if (move) return;
    if (turn(shapeNow())) observer.disconnect();
  });
  const watch = () => {
    observer.disconnect();
    observer.observe(wrapper);
  };
  chatTop = chatNow()?.scrollTop || 0;
  doc.addEventListener('scroll', onScroll, { capture: true, passive: true });
  for (const name of CHANGES) doc.addEventListener(name, keep, { capture: true, passive: true });
  watch();
  return () => {
    doc.removeEventListener('scroll', onScroll, { capture: true });
    for (const name of CHANGES) doc.removeEventListener(name, keep, { capture: true });
    observer.disconnect();
    settle();
  };
}
