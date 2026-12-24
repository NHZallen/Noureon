// The message box under a picture that is looked at by itself: what is typed there is asked in the conversation the picture stands in. Our own message box, with what fits here: the "+" only
// opens the camera or adds a picture or a video, each when the model of the conversation can take it, and is not there when it can take none.

import { icon, make, press } from './viewer-parts.js';

const TOUCH = '(hover: none), (pointer: coarse)';

/**
 * `takes`: { pictures, videos }. `read(file)`: a chosen file as the chat sends it. `camera({ take, fail })`: the camera of a computer, when it has one (a phone opens its own from the choice
 * of a file). `send({ text, files })`: it goes out.
 */
export function createAskBox({ takes, read, camera, send, words, placeholder = words.ask }) {
  const dom = make('form', 'pv-ask');
  const shelf = make('div', 'pv-files');
  const line = make('div', 'pv-line');
  const text = make('textarea', 'pv-text');
  Object.assign(text, { rows: 1, enterKeyHint: 'send' });
  const about = (words) => { text.placeholder = words; text.setAttribute('aria-label', words); };
  about(placeholder);
  const go = press('pv-send', words.send, 'send', 2.8);
  go.type = 'submit';
  line.append(text, go);
  const note = make('div', 'pv-note');
  note.setAttribute('role', 'alert');
  dom.append(note, shelf, line);

  // ---- what is added ----
  let files = [];
  let busy = false;
  const ready = () => { go.disabled = busy || (!text.value.trim() && !files.length); };
  const add = (list) => {
    for (const file of list) {
      const one = { read: read(file), link: URL.createObjectURL(file) };
      const card = make('div', 'pv-file');
      const seen = make(file.type.startsWith('video/') ? 'video' : 'img');
      if (seen.tagName === 'VIDEO') Object.assign(seen, { muted: true, playsInline: true, preload: 'metadata', src: `${one.link}#t=0.1` }); else Object.assign(seen, { alt: file.name, src: one.link });
      const away = press('pv-file-away', words.remove, 'close', 2.6);
      const drop = () => { files = files.filter((other) => other !== one); card.remove(); URL.revokeObjectURL(one.link); ready(); };
      away.onclick = drop;
      one.read.catch(drop);
      card.append(seen, away);
      shelf.append(card);
      files.push(one);
    }
    ready();
  };
  const chooser = (accept, capture = false) => {
    const input = make('input');
    Object.assign(input, { type: 'file', accept, multiple: !capture, hidden: true });
    if (capture) input.setAttribute('capture', 'environment');
    input.onchange = () => { add([...input.files]); input.value = ''; };
    dom.append(input);
    return () => input.click();
  };
  const phone = globalThis.matchMedia?.(TOUCH).matches;
  const photograph = () => { note.textContent = ''; void camera({ take: (file) => add([file]), fail: (why) => { note.textContent = why; } }); };

  // ---- the "+" ----
  const ways = [
    takes.pictures && (phone || camera) && ['camera', phone ? chooser('image/*', true) : photograph],
    takes.pictures && ['picture', chooser('image/*')],
    takes.videos && ['video', chooser('video/*')]
  ].filter(Boolean);
  let shut = () => false;
  if (ways.length) {
    const plus = press('pv-add', words.add, 'add');
    const menu = make('div', 'pv-menu');
    menu.setAttribute('role', 'menu');
    const open = (on) => { menu.classList.toggle('is-open', on); menu.inert = !on; plus.setAttribute('aria-expanded', String(on)); };
    for (const [name, choose] of ways) {
      const item = make('button', 'pv-way');
      item.type = 'button';
      item.setAttribute('role', 'menuitem');
      item.append(icon(name), make('span', '', words[name]));
      item.onclick = () => { open(false); choose(); };
      menu.append(item);
    }
    plus.setAttribute('aria-haspopup', 'menu');
    // One way only: it needs no menu.
    plus.onclick = () => { if (ways.length === 1) menu.firstChild.click(); else open(!menu.classList.contains('is-open')); };
    shut = () => { const was = menu.classList.contains('is-open'); open(false); return was; };
    open(false);
    line.prepend(plus);
    dom.append(menu);
  }

  // ---- typing and sending ----
  const grow = () => {
    text.style.height = 'auto';
    text.style.height = `${text.scrollHeight}px`;
    dom.classList.toggle('is-tall', text.scrollHeight > 44);
  };
  text.oninput = () => { note.textContent = ''; grow(); ready(); };
  text.onkeydown = (event) => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    dom.requestSubmit();
  };
  dom.onsubmit = async (event) => {
    event.preventDefault();
    if (go.disabled) return;
    busy = true;
    ready();
    text.blur();
    const added = (await Promise.all(files.map((one) => one.read.catch(() => null)))).filter(Boolean);
    try { await send({ text: text.value.trim(), files: added }); } finally { busy = false; ready(); }
  };
  ready();

  return {
    dom,
    /** Closes the menu of the "+"; true when it was open. */
    shut,
    typing: () => document.activeElement === text,
    rest: () => text.blur(),
    /** What the box says while it is empty. */
    about,
    end: () => files.forEach((one) => URL.revokeObjectURL(one.link))
  };
}
