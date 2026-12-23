// The big screen of the browser agent (design section 16; the sizes and the ways between them: Linear NOU-245). There are three sizes, one step at a time: pill, card, this. The arrows that point inward put it
// back to the card; the cross on the picture ends the browser and nothing else.
// On a phone it is a page of its own: the arrows, the site and a menu at the top, then the screen from edge to edge (there is no tab strip: the screen has the browser's own), then, while the model works, empty
// room and Take over; a pull down on the picture or a press on the room puts it back too, and two fingers or two taps zoom (screen-gestures.js). When the person has taken over the room is a trackpad, a row of
// tools (keyboard, paste, refresh) is under it, and one button gives the browser back to the model. The menu holds back, a screenshot for the model, copying the address and the ratio of the screen. What it asks
// of the browser it asks of a `controller`; it draws from the `state` it is told.
//   state: { domain, url, control: 'model' | 'user', reveal (the eye: what is typed into a field that holds a secret is shown as typed, while the person holds the browser), ratio, over, label, status: 'run' | 'done' | 'help' | 'fail', steps: [{ label, state }] }
// Over the lower edge of the screen are the capsule that says what is done (a press shows the steps over the screen) and the cross.
// On a computer (`layout: 'panel'`) it is the panel at the right (browser-live/panel-dock.js says how wide): the arrows and the menu are at its top right; there is no trackpad: the person points and types on the
// screen itself (the mouse, the wheel, the keys); with the browser in their hands there is a row for the address, and under the screen Paste and Screenshot are on the left and Give back on the right.
//   controller: { onClose, onStop, onTakeOver, onGiveBack, onReveal(bool), onBack, onScreenshot, onCopyUrl, onRefresh, onRatio(key), onNavigate(url) }

import { sandboxText } from '../../runtime/sandbox/sandbox-texts.js';
import { createLiveView } from './live-view.js';
import { attachScreenGestures } from './screen-gestures.js';
import { boxOf, canMove, FLIGHT_EASE, FLIGHT_MS } from './screen-flight.js';
import { createTrackpad } from './trackpad.js';
import { DEFAULT_RATIO, ratioOf, RATIO_KEYS } from './ratios.js';

const SVG = 'http://www.w3.org/2000/svg';
const PATHS = {
  x: 'M6 6l12 12M18 6L6 18',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  plus: 'M12 5v14M5 12h14',
  shrink: 'M4 14h6v6M20 10h-6V4',
  hand: 'M8 13V6.5a1.5 1.5 0 013 0V12M11 11V4.5a1.5 1.5 0 013 0V12M14 11.5V6.5a1.5 1.5 0 013 0V14a6 6 0 01-6 6h-.5a5 5 0 01-4.2-2.3L4 14.5a1.6 1.6 0 012.5-2L8 14',
  keyboard: 'M3 7h18v10H3zM7 11h.01M11 11h.01M15 11h.01M7 14h10',
  trackpad: 'M4 5h16v14H4zM4 15h16M12 15v4',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z',
  eyeOff: 'M3 3l18 18M10.6 6.2A9.8 9.8 0 0112 6c6 0 10 6 10 6a17 17 0 01-3.2 3.9M6.6 6.7C3.9 8.4 2 12 2 12s4 6 10 6c1.4 0 2.7-.3 3.8-.8M9.9 9.9a3 3 0 004.2 4.2',
  paste: 'M9 4h6v3H9zM7 5.5H6a1 1 0 00-1 1V20a1 1 0 001 1h12a1 1 0 001-1V6.5a1 1 0 00-1-1h-1',
  refresh: 'M20 12a8 8 0 11-2.6-5.9M20 4v5h-5',
  back: 'M15 5l-7 7 7 7',
  shot: 'M4 8V5h3M17 5h3v3M20 16v3h-3M7 19H4v-3M8 12h8',
  link: 'M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3A4 4 0 0010 18.7l1-1',
  file: 'M7 3h7l4 4v14H7zM14 3v4h4',
  stop: 'M7 7h10v10H7z',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  warn: 'M12 4l9 16H3zM12 10v4.5M12 17.2h.01'
};
const icon = (document, name, size = 18) => {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', PATHS[name]);
  svg.append(path);
  return svg;
};

const PAD_GAIN = 1.5; // a slide across the pad moves the circle one and a half screens
const KEYS = [['Escape', 'Esc'], ['Tab', 'Tab'], ['ArrowLeft', '←'], ['ArrowUp', '↑'], ['ArrowDown', '↓'], ['ArrowRight', '→'], ['Enter', '↵']];

export function createFocusMode({ document, host = document.body, language = 'zh-TW', layout = 'phone', source = null, state: initial = {}, controller = {}, readClipboard = null }) {
  const panel = layout === 'panel';
  const t = (key) => sandboxText(language, key);
  let state = { domain: '', url: '', control: 'model', ratio: DEFAULT_RATIO, over: false, label: '', status: 'run', steps: [], ...initial };
  const ask = (name, ...args) => controller[name]?.(...args);

  const make = (tag, className, attrs = {}) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, value));
    return node;
  };
  const button = (className, label, onClick, child, text = '') => {
    const node = make('button', className, { type: 'button', 'aria-label': label, title: label });
    if (child) node.append(child);
    if (text) node.append(Object.assign(make('span'), { textContent: text }));
    node.addEventListener('click', onClick);
    return node;
  };

  const root = make('div', `bf${panel ? ' is-panel' : ''}`, { role: 'dialog', 'aria-label': t('browserCardLabel') });
  // What the page or the panel stands on: a thing of its own, so that it can come in and go while the picture moves over it (screen-flight.js).
  const ground = make('div', 'bf-ground');
  // The top.
  const top = make('div', 'bf-top');
  const dot = make('i', 'bf-dot');
  const site = make('span', 'bf-site');
  const menuButton = button('bf-icon', t('browserMore'), () => toggleMenu(), icon(document, 'more'));
  const smaller = button('bf-icon', t('browserToCard'), () => ask('onClose'), icon(document, 'shrink'));
  smaller.dataset.act = 'smaller';
  top.append(smaller, make('div', 'bf-domain'), menuButton);
  top.querySelector('.bf-domain').append(dot, site);
  // No tab strip of our own: the screen shows the browser's own. The empty row only keeps the layout (it pushes the screen down while the model works; on a computer it fills the head).
  const tabs = make('div', 'bf-tabs');
  // The screen: its place, and in it the picture with what lies over it (the picture alone moves between the card and here).
  const slot = make('div', 'bf-screen');
  const screen = make('div', 'bf-pic');
  slot.append(screen);
  const view = createLiveView({ document, host: screen, ratio: state.ratio, source });
  // The row over the lower edge of the screen: the capsule opens the steps, the cross ends the browser.
  const row = make('div', 'bf-row');
  const capsule = make('button', 'bf-cap', { type: 'button', 'aria-label': t('browserProgress') });
  const capLead = make('span', 'bcard-lead');
  const capText = make('span', 'bcard-text', { 'aria-live': 'polite' });
  capsule.append(capLead, capText);
  capsule.addEventListener('click', () => setSteps(!stepsOpen));
  const cancel = button('bf-round', t('browserCancel'), () => ask('onStop'), icon(document, 'x', 18));
  cancel.dataset.act = 'stop';
  row.append(capsule, cancel);
  // The steps, over the screen.
  const stepsBox = make('div', 'bf-steps');
  stepsBox.hidden = true;
  const stepsHead = make('div', 'bf-steps-head');
  const stepsTitle = make('span');
  stepsTitle.textContent = t('browserProgress');
  stepsHead.append(stepsTitle, button('bf-steps-close', t('browserBack'), () => setSteps(false), icon(document, 'x', 15)));
  const stepsList = make('ul', 'bf-steps-list');
  stepsBox.append(stepsHead, stepsList);
  screen.append(stepsBox, row);
  let stepsOpen = false;
  const setSteps = (open) => {
    stepsOpen = open;
    stepsBox.hidden = !open;
    stepsBox.inert = !open;
  };
  // What a finger can do on the picture, said under it while the model works.
  const hint = make('div', 'bf-hint');
  hint.textContent = t('browserScreenHint');
  const pad = make('div', 'bf-pad', { 'aria-label': t('browserPadHint') });
  pad.append(Object.assign(make('div', 'bf-pad-hint'), { textContent: t('browserPadHint') }));
  const tools = make('div', 'bf-tools');
  // While the keyboard is open the same button goes back to the trackpad, and says so (it said "Keyboard" over the keyboard, and read as if it were the way to open what was open).
  const keyboardButton = button('bf-tool', t('browserKeyboard'), () => setKeyboard(!keyboardOpen), icon(document, 'keyboard', 17), t('browserKeyboard'));
  const pasteButton = button('bf-tool', t('browserPaste'), () => void paste(), icon(document, 'paste', 17), t('browserPaste'));
  const refreshButton = button('bf-tool', t('browserRefresh'), () => ask('onRefresh'), icon(document, 'refresh', 17), t('browserRefresh'));
  // The eye: the fields that hold a secret are dots (so that nobody who looks over a shoulder, and no model, reads them); while the browser is in the person's hands they can show what they type, as on any password field.
  const revealTool = () => button('bf-tool', t('browserReveal'), () => ask('onReveal', !state.reveal), icon(document, 'eye', 17), t('browserReveal'));
  const revealButtons = [revealTool(), revealTool()];
  tools.append(keyboardButton, pasteButton, refreshButton, revealButtons[0]);
  // The keyboard of the person: long text is written here first and sent in one go; the keys that a phone keyboard does not have are in a row over it.
  const keyboard = make('div', 'bf-kb');
  const keyRow = make('div', 'bf-kb-keys');
  KEYS.forEach(([name, label]) => keyRow.append(button('bf-key', label, () => { view.source?.input?.key?.(name, true); view.source?.input?.key?.(name, false); }, null, label)));
  const field = make('textarea', 'bf-kb-field', { rows: '2', placeholder: t('browserTypeHere'), 'aria-label': t('browserKeyboard') });
  const send = button('bf-kb-send', t('browserSendText'), () => sendText(), null, t('browserSendText'));
  const typing = make('div', 'bf-kb-type');
  typing.append(field, send);
  keyboard.append(keyRow, typing);
  const actions = make('div', 'bf-actions');
  const takeButton = button('bf-act is-primary', t('browserTakeOver'), () => ask('onTakeOver'), icon(document, 'hand', 17), t('browserTakeOver'));
  const giveButton = button('bf-act is-primary', t('browserGiveBack'), () => ask('onGiveBack'), icon(document, 'check', 17), t('browserGiveBack'));
  actions.append(takeButton, giveButton);
  // The panel of a computer: the arrows and the menu are at its top right; the address row is there when the browser is in the person's hands.
  const head = make('div', 'bf-head');
  const urlRow = make('div', 'bf-url');
  const urlField = make('input', 'bf-url-field', { type: 'text', spellcheck: 'false', autocapitalize: 'none', autocomplete: 'off', 'aria-label': t('browserUrl'), placeholder: t('browserUrl') });
  urlField.addEventListener('keydown', (event) => { if (event.key === 'Enter') ask('onNavigate', urlField.value.trim()); });
  urlRow.append(urlField);
  // Under the screen: while the model works, Stop and Take over; in the person's hands, Paste and Screenshot on the left and Give back on the right.
  const bar = make('div', 'bf-bar');
  const barTools = make('div', 'bf-bar-tools');
  barTools.append(
    button('bf-tool', t('browserPaste'), () => void paste(), icon(document, 'paste', 17), t('browserPaste')),
    button('bf-tool', t('browserScreenshotToModel'), () => ask('onScreenshot'), icon(document, 'shot', 17), t('browserScreenshotToModel'))
  );
  barTools.append(revealButtons[1]);
  if (panel) {
    head.append(tabs, smaller, menuButton);
    bar.append(barTools, actions);
    root.append(ground, head, urlRow, slot, bar);
  } else {
    root.append(ground, top, tabs, slot, hint, pad, tools, keyboard, actions);
  }
  // Everything beside the picture: it fades while the picture moves.
  const around = panel ? [head, urlRow, bar] : [top, hint, pad, tools, keyboard, actions];
  host.append(root);

  // The fingers on the picture of a phone. A pull takes the picture with it and lets the conversation show behind; let go far enough down it goes back to the card from there.
  const gestures = panel ? null : attachScreenGestures({
    surface: view.element,
    frame: screen,
    canPull: () => state.control !== 'user',
    onPull: (dx, dy) => {
      const gone = Math.min(1, Math.max(0, dy) / 280);
      root.classList.add('is-pulled');
      screen.style.transform = `translate(${dx * 0.6}px, ${dy}px) scale(${1 - Math.min(0.35, Math.max(0, dy) / 900)})`;
      ground.style.opacity = String(1 - gone);
      around.forEach((part) => { part.style.opacity = String(1 - Math.min(1, gone * 3)); });
    },
    onPullEnd: (closes) => {
      if (closes) { ask('onClose'); return; }
      const from = { transform: screen.style.transform };
      const faded = ground.style.opacity;
      const rest = () => { root.classList.remove('is-pulled'); };
      [screen, ground, ...around].forEach((part) => { part.style.transform = ''; part.style.opacity = ''; });
      if (!from.transform || !canMove(screen)) { rest(); return; }
      ground.animate([{ opacity: faded }, { opacity: 1 }], { duration: 300, easing: FLIGHT_EASE });
      screen.animate([from, { transform: 'none' }], { duration: 300, easing: FLIGHT_EASE }).finished.then(rest, rest);
    },
    onZoom: (zoom) => { root.classList.toggle('is-near', zoom > 1.02); }
  });

  // The cursor of the person.
  let cursor = { x: 0.5, y: 0.5 };
  const screenAspect = () => {
    const { width, height } = ratioOf(state.ratio);
    return width / height;
  };
  // (the source of the view: the stream may be a new one after a reconnect)
  const input = () => view.source?.input;
  const place = (down) => {
    view.moveCursor(cursor.x, cursor.y, 'user');
    gestures?.follow(cursor.x, cursor.y);
    input()?.pointer?.(cursor.x, cursor.y, down ? 'drag' : 'move');
  };
  const trackpad = createTrackpad({
    width: () => pad.clientWidth || 1,
    onMove: (dx, dy) => {
      cursor = { x: Math.min(1, Math.max(0, cursor.x + dx * PAD_GAIN)), y: Math.min(1, Math.max(0, cursor.y + dy * PAD_GAIN * screenAspect())) };
      place(trackpad.dragging);
    },
    onClick: () => {
      view.moveCursor(cursor.x, cursor.y, 'user');
      view.press(true);
      input()?.pointer?.(cursor.x, cursor.y, 'down');
      input()?.pointer?.(cursor.x, cursor.y, 'up');
      setTimeout(() => view.press(false), 120);
    },
    onDragStart: () => { view.press(true); input()?.pointer?.(cursor.x, cursor.y, 'down'); },
    onDragEnd: () => { view.press(false); input()?.pointer?.(cursor.x, cursor.y, 'up'); },
    onScroll: (dx, dy) => {
      const { width, height } = ratioOf(state.ratio);
      input()?.wheel?.(-dx * width * PAD_GAIN, -dy * height * PAD_GAIN, cursor.x, cursor.y);
    }
  });
  // A long press or a double tap on the pad starts a selection on a phone, and a long press the callout: neither is wanted here (the CSS says so too; this is for the browsers that ask the page).
  for (const name of ['selectstart', 'contextmenu', 'dblclick']) pad.addEventListener(name, (event) => event.preventDefault());
  pad.addEventListener('pointerdown', (event) => { pad.setPointerCapture?.(event.pointerId); trackpad.down(event.pointerId, event.clientX, event.clientY, event.timeStamp); });
  pad.addEventListener('pointermove', (event) => trackpad.move(event.pointerId, event.clientX, event.clientY, event.timeStamp));
  pad.addEventListener('pointerup', (event) => trackpad.up(event.pointerId, event.timeStamp));
  pad.addEventListener('pointercancel', () => trackpad.cancel());

  // On a computer the person points at the screen itself: the mouse, the wheel, the keys and what they paste go into the browser while it is in their hands.
  const pointOf = (event) => view.pointFromClient(event.clientX, event.clientY);
  const mine = () => panel && state.control === 'user';
  if (panel) {
    const surface = view.element;
    surface.tabIndex = 0;
    surface.addEventListener('pointermove', (event) => { if (!mine() || !view.pictureReady()) return; const { x, y } = pointOf(event); view.moveCursor(x, y, 'user'); input()?.pointer?.(x, y, event.buttons ? 'drag' : 'move'); });
    surface.addEventListener('pointerdown', (event) => { if (!mine() || !view.pictureReady()) return; surface.focus?.(); const { x, y } = pointOf(event); view.press(true); input()?.pointer?.(x, y, 'down'); });
    surface.addEventListener('pointerup', (event) => { if (!mine() || !view.pictureReady()) { view.press(false); return; } const { x, y } = pointOf(event); view.press(false); input()?.pointer?.(x, y, 'up'); });
    surface.addEventListener('wheel', (event) => { if (!mine() || !view.pictureReady()) return; event.preventDefault?.(); const { x, y } = pointOf(event); input()?.wheel?.(event.deltaX, event.deltaY, x, y); }, { passive: false });
    surface.addEventListener('keydown', (event) => { if (!mine() || event.metaKey || event.ctrlKey) return; event.preventDefault?.(); input()?.key?.(event.key, true); });
    surface.addEventListener('keyup', (event) => { if (!mine() || event.metaKey || event.ctrlKey) return; event.preventDefault?.(); input()?.key?.(event.key, false); });
    surface.addEventListener('paste', (event) => { if (!mine()) return; event.preventDefault?.(); const text = event.clipboardData?.getData?.('text') || ''; if (text) input()?.text?.(text); });
  }

  let keyboardOpen = false;
  const setKeyboard = (open) => {
    keyboardOpen = open;
    keyboard.hidden = !open;
    keyboardButton.classList.toggle('is-on', open);
    const word = t(open ? 'browserTrackpad' : 'browserKeyboard');
    keyboardButton.setAttribute('aria-label', word);
    keyboardButton.title = word;
    keyboardButton.replaceChildren(icon(document, open ? 'trackpad' : 'keyboard', 17), Object.assign(make('span'), { textContent: word }));
    if (open) field.focus?.();
  };
  const sendText = () => {
    const value = field.value;
    if (!value) return;
    input()?.text?.(value);
    field.value = '';
  };
  const paste = async () => {
    let value = '';
    try {
      value = await (readClipboard ? readClipboard() : document.defaultView?.navigator?.clipboard?.readText?.());
    } catch {
      value = '';
    }
    // The phone did not give the clipboard: the keyboard of the page opens, and the person pastes there.
    if (value) input()?.text?.(value);
    else setKeyboard(true);
  };

  // The menu at the top right.
  let menu = null;
  const closeMenu = () => {
    menu?.remove();
    menu = null;
  };
  const toggleMenu = () => {
    if (menu) { closeMenu(); return; }
    menu = make('div', 'bf-menu', { role: 'menu' });
    const item = (name, label, run, extra = '') => {
      const node = button(`bf-menu-item ${extra}`.trim(), label, () => { closeMenu(); run(); }, icon(document, name, 17), label);
      node.setAttribute('role', 'menuitem');
      return node;
    };
    menu.append(
      item('back', t('browserBackPage'), () => ask('onBack')),
      item('shot', t('browserScreenshotToModel'), () => ask('onScreenshot')),
      item('link', t('browserCopyUrl'), () => ask('onCopyUrl')),
      Object.assign(make('div', 'bf-menu-group'), { textContent: t('browserRatioTitle') })
    );
    const labels = { '4:3': t('browserRatio43'), '16:9': t('browserRatio169'), portrait: t('browserRatioPortrait') };
    RATIO_KEYS.forEach((key) => {
      const row = button(`bf-menu-item bf-menu-ratio${state.ratio === key ? ' is-on' : ''}`, labels[key], () => { closeMenu(); ask('onRatio', key); }, state.ratio === key ? icon(document, 'check', 17) : make('span', 'bf-menu-gap'), labels[key]);
      row.setAttribute('role', 'menuitemradio');
      row.setAttribute('aria-checked', String(state.ratio === key));
      menu.append(row);
    });
    root.append(menu);
  };
  root.addEventListener('keydown', (event) => { if (event.key === 'Escape') closeMenu(); });
  // A press on the empty room puts the screen back to the card, as the arrows do; when the browser is in the person's hands that room is the trackpad.
  if (!panel) {
    root.addEventListener('click', (event) => {
      if (state.control === 'user' || menu) return;
      if ([root, ground, actions, top, tabs, hint].includes(event.target)) ask('onClose');
    });
  }

  const render = () => {
    const user = state.control === 'user';
    root.dataset.control = state.control;
    root.dataset.over = String(Boolean(state.over));
    site.textContent = state.domain || t('browserCardLabel');
    dot.classList.toggle('is-user', user);
    pad.hidden = !user;
    tools.hidden = !user;
    keyboard.hidden = !user || !keyboardOpen;
    takeButton.hidden = user || state.over;
    giveButton.hidden = !user;
    view.setRatio(state.ratio);
    slot.style.setProperty('--bl-ratio', view.element.style.getPropertyValue('--bl-ratio'));
    urlRow.hidden = !(panel && user);
    if (panel && document.activeElement !== urlField) urlField.value = state.url || '';
    barTools.hidden = !user;
    for (const eye of revealButtons) {
      const label = state.reveal && user ? t('browserHide') : t('browserReveal');
      eye.setAttribute('aria-label', label);
      eye.setAttribute('aria-pressed', String(Boolean(state.reveal && user)));
      eye.title = label;
      eye.classList.toggle('is-on', Boolean(state.reveal && user));
      const word = eye.querySelector('span');
      if (word) word.textContent = label;
      eye.querySelector('svg')?.replaceWith(icon(document, state.reveal && user ? 'eyeOff' : 'eye', 17));
    }
    hint.hidden = user;
    cancel.hidden = Boolean(state.over);
    capText.textContent = state.label || t('browserCardLabel');
    const lead = make('span', `bcard-icon is-${state.status || 'run'}`);
    if ((state.status || 'run') === 'run') lead.append(make('i', 'bcard-spin'));
    else lead.append(icon(document, state.status === 'done' ? 'check' : state.status === 'help' ? 'warn' : state.status === 'hold' ? 'hand' : 'x', 14));
    capLead.replaceChildren(lead);
    stepsList.replaceChildren(...(state.steps || []).map((step) => {
      const item = make('li', `bf-step is-${step.state}`);
      const tick = make('i', 'bf-step-tick');
      if (step.state === 'done') tick.append(icon(document, 'check', 9));
      else if (step.state === 'fail') tick.append(icon(document, 'x', 9));
      const text = make('span');
      text.textContent = step.label;
      item.append(tick, text);
      return item;
    }));
  };
  render();

  return {
    get element() { return root; },
    get view() { return view; },
    /** Closes the menu; whether it was open. */
    closeMenu() { const was = Boolean(menu); closeMenu(); return was; },
    /** The parts that move when the screen comes and goes (sandbox/focus-moves.js). */
    parts: { ground, slot, picture: screen, around },
    get state() { return { ...state }; },
    /** Draws again from a new state (the parts of it that are given). */
    update(next) {
      const held = state.control;
      state = { ...state, ...next };
      const changesHands = state.control !== held;
      // On a phone the picture goes up to the top when the person takes over, and the trackpad comes up under it (and back down when it is given back).
      const from = changesHands && !panel && canMove(screen) ? boxOf(slot) : null;
      if (changesHands) gestures?.reset({ soft: false });
      if (state.control !== 'user') { setKeyboard(false); state.reveal = false; }
      render();
      const to = from && boxOf(slot);
      if (!to) return;
      const how = { duration: FLIGHT_MS, easing: FLIGHT_EASE };
      screen.animate([{ transform: `translateY(${from.top - to.top}px)` }, { transform: 'none' }], how);
      [pad, tools].filter((part) => !part.hidden).forEach((part) => part.animate([{ opacity: 0, transform: 'translateY(3rem)' }, { opacity: 1, transform: 'none' }], how));
    },
    destroy() {
      closeMenu();
      trackpad.cancel();
      gestures?.detach();
      view.destroy();
      root.remove();
    }
  };
}
