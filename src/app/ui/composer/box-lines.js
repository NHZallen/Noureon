// The message box of a phone is one line while nothing is typed and two rows while it is typed in (mobile-composer-layout.css says when). By style alone it went from one to the other between two
// pictures; here it goes the way the reference app has it (Allen's recordings, 2026-12-25): its foot stays where it is and its top moves, the words that ask slide between the middle of the line and
// the start of the first row, the model's name fades in and out, and a chat that stands at its end moves along. A box that gets files grows the same way.
//
// The box has its new shape at once: a phone looks where it stands at the very moment it is typed in, and the page is laid out once, not at every picture. What is seen is played by a ground of
// its own that lies under what is in the box: a foot that stands still and a head that slides over it, with the words beside them. Only places and opacity move, so the phone draws the way by
// itself, also while the page is busy (the height of the box was played before: every picture of it laid the page out again, and on a slow phone half of them were lost). Nothing in the box itself is
// moved but its tools: words moved inside the field counted as text that does not fit, and the box was made taller on its way (composer-growth-watch.js). Loaded with the phone part of the picker.

import { KEYBOARD_CURVE } from '../../runtime/features/keyboard-motion.js';

const OPEN_MS = 300;
const CLOSE_MS = 280;
/** (The page is not shown while an iPhone begins to take its keyboard away: a movement that began at once would be half over when it is first seen.) */
const CLOSE_DELAY_MS = 60;
const TOOLS = '#file-input-container, .voice-mic, #submit-btn';
/** Files that came or went change the height by at least this much. */
const FILES_PX = 24;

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
      const side = Number.parseFloat(style.paddingLeft) || 0;
      const room = rect.width - side - (Number.parseFloat(style.paddingRight) || 0);
      const centred = shape === 'line' ? Math.max(0, (room - wordsWide(style)) / 2) : 0;
      words = { x: rect.left - box.left + side + centred, y: box.bottom - rect.top - (Number.parseFloat(style.paddingTop) || 0), room };
    }
    const model = place(wrapper.querySelector('#model-picker-btn'));
    // (How wide it may be: its name changes without the box changing.)
    if (model) model.room = wrapper.querySelector('#submit-btn, .voice-mic') ? box.width - model.x - 56 : box.width - model.x;
    return { height: box.height, bottom: box.bottom, tools, words, model, files: wrapper.querySelector('.input-media-preview')?.offsetHeight || 0 };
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
    delete wrapper.dataset.boxMoving;
    for (const step of undo) step();
    for (const animation of animations) animation.cancel();
    // (Its own ground is there again at once: its colours have a way of their own while the slider comes and goes, model-picker-phone.css.)
    win.getComputedStyle(wrapper).backgroundColor;
    wrapper.style.removeProperty('transition');
  };

  /** The ground that is seen while the box goes: as tall as the taller of the two shapes, on the foot of the box, drawn as the box is drawn. */
  const groundOf = (tall, low) => {
    const part = (name, inside) => {
      const element = Object.assign(doc.createElement('div'), { className: name });
      if (inside) element.append(inside);
      return element;
    };
    const { backgroundColor, borderTopColor, borderTopWidth } = win.getComputedStyle(wrapper);
    const head = part('box-head');
    const ground = part('box-ground', part('box-head-room', head));
    ground.append(part('box-foot'));
    ground.setAttribute('aria-hidden', 'true');
    ground.style.cssText = `--of-box: ${backgroundColor}; --of-edge: ${borderTopColor}; --edge: ${borderTopWidth}; --foot: ${low / 2}px; height: ${tall}px`;
    return { ground, head };
  };

  const play = (to, before) => {
    // Called back halfway: from where it stands now.
    const stood = move ? move.bottom - move.head.getBoundingClientRect().top : before.height;
    settle();
    wrapper.style.setProperty('transition', 'none', 'important');
    const after = read(to);
    seen[to] = after;
    // (How much of the way there is to go.)
    const between = before.height - after.height;
    const part = between ? Math.min(1, Math.max(0, (stood - after.height) / between)) : 0;
    const grown = (after.height - before.height) * part;
    const opens = after.height > before.height;
    const timing = { duration: opens ? OPEN_MS : CLOSE_MS, delay: opens ? 0 : CLOSE_DELAY_MS, easing: KEYBOARD_CURVE, fill: 'both' };
    const tall = Math.max(after.height, after.height - grown);
    const { ground, head } = groundOf(tall, Math.min(after.height, before.height));
    const mine = { to, head, bottom: after.bottom, animations: [], undo: [() => ground.remove()] };
    move = mine;
    const run = (element, frames, more = {}) => {
      const animation = element.animate(frames, { ...timing, ...more });
      mine.animations.push(animation);
      return animation;
    };

    if (before.words || after.words) {
      const words = Object.assign(doc.createElement('div'), { className: 'box-words', textContent: input.dataset.placeholder || '' });
      const style = win.getComputedStyle(input);
      const at = after.words || before.words;
      words.style.cssText = `left: ${at.x}px; top: ${tall - at.y}px; max-width: ${(before.words || after.words).room}px; font: ${style.font}; line-height: ${style.lineHeight}; letter-spacing: ${style.letterSpacing}`;
      ground.append(words);
      if (before.words && after.words) {
        run(words, [{ transform: `translate(${(before.words.x - at.x) * part}px, ${(at.y - before.words.y) * part}px)` }, { transform: 'translate(0, 0)' }]);
        // (Something is typed before it has arrived.)
        const typed = () => { if (input.childNodes.length) words.remove(); };
        input.addEventListener('input', typed);
        mine.undo.push(() => input.removeEventListener('input', typed));
      } else run(words, [{ opacity: before.words ? 1 : 0 }, { opacity: before.words ? 0 : 1 }], { delay: before.words ? 0 : 100, duration: before.words ? 90 : 160, easing: 'ease-out' });
    }
    wrapper.prepend(ground);
    wrapper.dataset.boxMoving = to;

    const way = run(head, [{ transform: `translateY(${tall - after.height + grown}px)` }, { transform: `translateY(${tall - after.height}px)` }]);
    // (`translate`, not `transform`: that one is held at none for every button, settings.css.)
    for (const [element, place] of after.tools) {
      const was = before.tools.get(element);
      if (place && was && Math.abs(was.y - place.y) > 0.5) run(element, [{ translate: `0 ${(place.y - was.y) * part}px` }, { translate: '0 0' }]);
    }
    // The button that goes to the end of the chat stands on the box.
    const down = doc.getElementById('scroll-to-bottom-btn');
    if (down?.classList.contains('visible')) run(down, [{ translate: `0 ${grown}px` }, { translate: '0 0' }]);
    // Files are seen when the box has grown for them.
    if (after.files > before.files && opens) run(wrapper.querySelector('.input-media-preview'), [{ opacity: 0 }, { opacity: 1 }], { delay: 70, duration: 200, easing: 'ease-out' });

    // The model's name comes with the second row, and stays for a moment when the row has gone.
    const model = wrapper.querySelector('#model-picker-btn');
    if (after.model && !before.model) run(model, [{ opacity: 0 }, { opacity: 1 }], { delay: 50, duration: 220, easing: 'ease-out' });
    if (!after.model && before.model && model) {
      const ghost = model.cloneNode(true);
      ghost.removeAttribute('id');
      ghost.setAttribute('aria-hidden', 'true');
      ghost.classList.add('box-ghost');
      // (Its place is counted from the foot of the box, where #model-council-control lies while the box is one line: mobile-composer-layout.css.)
      ghost.style.cssText = `display: inline-flex !important; left: ${before.model.x}px; bottom: ${before.model.y}px; max-width: ${before.model.room}px !important`;
      wrapper.querySelector('#model-council-control').append(ghost);
      mine.undo.push(() => ghost.remove());
      run(ghost, [{ opacity: part }, { opacity: 0 }], { delay: 0, duration: 120, easing: 'ease-out' });
    }

    // The chat has another height above the box, and may have been scrolled with it: its words go there from where they stood. The strip the box has not reached yet still shows the chat.
    const chat = chatNow();
    const messages = doc.getElementById('message-list');
    if (chat && messages) {
      // (Under a finger it is the finger that scrolls it: keyboard-swipe.js.)
      const went = chat.__readerGuard?.holding ? 0 : (chat.scrollTop - (kept && win.performance.now() - kept.at < 200 ? kept.top : chatTop)) * part;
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
    way.finished.then(() => { if (move === mine) settle(); }, () => {});
  };

  const turn = (now) => {
    const was = shape;
    shape = now;
    const before = seen[was];
    if (!now || !was || !before || still.matches) {
      settle();
      if (now) seen[now] = read(now);
      return;
    }
    if (now !== was) {
      play(now, before);
      return;
    }
    // (The text got another line, or files came or went.)
    const after = read(now);
    seen[now] = after;
    const files = after.files - before.files;
    if (Math.abs(files) >= FILES_PX && Math.abs(after.height - before.height - files) < FILES_PX) play(now, before);
    else if (Math.abs(after.height - before.height) >= 1) settle();
  };

  // (Its real height changes once, when the shape does: that is all there is to watch.)
  const observer = new win.ResizeObserver(() => turn(shapeNow()));
  chatTop = chatNow()?.scrollTop || 0;
  doc.addEventListener('scroll', onScroll, { capture: true, passive: true });
  for (const name of CHANGES) doc.addEventListener(name, keep, { capture: true, passive: true });
  observer.observe(wrapper);
  return () => {
    doc.removeEventListener('scroll', onScroll, { capture: true });
    for (const name of CHANGES) doc.removeEventListener(name, keep, { capture: true });
    observer.disconnect();
    settle();
  };
}
