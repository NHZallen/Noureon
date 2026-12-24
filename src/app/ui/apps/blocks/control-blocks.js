// The blocks to set something with. What a person sets is told to the program at once (`app.press`), or, for what keeps changing under the finger, only the newest value (`app.follow`).

import { tone } from './colours.js';
import { button, clamp, counter, el, figure, flag, labelled, MARKS, mark, newId, num, optionLabel, optionValue, sameOption, textWidth } from './dom.js';
import { picture } from './icons.js';

/** The name an input is found by when it has no words around it. */
const nameOf = (node, ...names) => node.setAttribute('aria-label', names.find((one) => one) || '');

function stepper(app) {
  const { root, label } = labelled('aa-line');
  const box = el('div', 'aa-stepper');
  const [less, value, more] = [button(), counter(), button()];
  less.append(mark(MARKS.less));
  more.append(mark(MARKS.more));
  box.append(less, value.dom, more);
  root.append(box);
  let p = {};
  const go = (by) => {
    const next = Number(clamp(num(p.value) + by * num(p.step, 1), num(p.min, 0), num(p.max, 1e9)).toFixed(6));
    if (next !== num(p.value)) app.press(p.onChange, next);
  };
  // Held down it keeps counting.
  for (const [node, by] of [[less, -1], [more, 1]]) {
    let timer = 0;
    let held = false;
    const stop = () => clearTimeout(timer);
    const again = (wait) => { timer = setTimeout(() => { held = true; go(by); again(80); }, wait); };
    node.onpointerdown = () => { held = false; stop(); again(420); };
    node.onpointerup = node.onpointerleave = node.onpointercancel = stop;
    node.onclick = () => { if (!held) go(by); held = false; };
  }
  return {
    dom: root,
    set: (props) => {
      p = props;
      label(p.label);
      // 180000 is read better as 180,000; a year, counted one by one, stays a year.
      const large = Math.abs(num(p.value)) >= (num(p.step, 1) > 1 ? 1000 : 10_000);
      value.set(p.shown ?? (large ? figure(num(p.value), Number.isInteger(num(p.value)) ? 0 : 2, app.language) : p.value));
      less.disabled = num(p.value) <= num(p.min, 0);
      more.disabled = num(p.value) >= num(p.max, 1e9);
      nameOf(less, `${p.label || ''} −`.trim());
      nameOf(more, `${p.label || ''} +`.trim());
    }
  };
}

// A few short options stand in one capsule; long ones, or many, stand as pills that wrap.
function choice(app) {
  const { root, label } = labelled('aa-line');
  const box = el('div', 'aa-choice');
  const thumb = el('i');
  box.append(thumb);
  box.setAttribute('role', 'group');
  root.append(box);
  let p = {};
  let count = -1;
  return {
    dom: root,
    set: (props) => {
      p = { ...props, options: Array.isArray(props.options) ? props.options : [] };
      label(p.label);
      nameOf(box, p.label);
      const names = p.options.map(optionLabel);
      if (count !== names.length) {
        count = names.length;
        box.style.setProperty('--n', count || 1);
        box.replaceChildren(thumb, ...names.map((_name, i) => { const node = button(); node.onclick = () => app.press(p.onChange, optionValue(p.options[i])); return node; }));
      }
      // Each has the same width, so the longest one says how wide the capsule is.
      const wide = names.length * (18 + Math.max(0, ...names.map((name) => textWidth(name)))) + 6;
      box.style.setProperty('--wide', `${wide}px`);
      flag(box, 'long', wide > (p.label ? 250 : 312));
      const now = p.options.findIndex((one) => sameOption(one, p.value));
      thumb.hidden = now < 0;
      thumb.style.transform = `translateX(${Math.max(0, now) * 100}%)`;
      names.forEach((name, i) => { const node = box.children[i + 1]; node.textContent = name; node.setAttribute('aria-pressed', String(i === now)); });
    }
  };
}

function select(app) {
  const root = el('span', 'aa-select');
  const dom = el('select', 'aa-input');
  dom.id = newId();
  root.append(dom, mark(MARKS.down));
  let p = {};
  dom.onchange = () => app.press(p.onChange, optionValue(p.options[dom.selectedIndex]));
  return {
    dom: root,
    set: (props) => {
      p = { ...props, options: Array.isArray(props.options) ? props.options : [] };
      nameOf(dom, p.label);
      const names = p.options.map(optionLabel);
      if (dom.options.length !== names.length) dom.replaceChildren(...names.map((name) => el('option', '', name)));
      names.forEach((name, i) => { if (dom.options[i].textContent !== name) dom.options[i].textContent = name; });
      dom.selectedIndex = p.options.findIndex((one) => sameOption(one, p.value));
    }
  };
}

function field(app) {
  const root = el('div', 'aa-field');
  const id = newId();
  let dom = el('input', 'aa-input');
  let p = {};
  let icon = null;
  let shownIcon = '';
  let typed = 0; // how many times something was typed
  let told = 0; // up to which of them the program has answered
  const isNumber = () => p.type === 'number';
  const read = () => (isNumber() ? num(dom.value.replace(/[^\d.-]/g, '')) : dom.value);
  const pretty = () => {
    if (!isNumber()) return p.value ?? '';
    return p.value ? figure(num(p.value), Number.isInteger(num(p.value)) ? 0 : 2, app.language) : '';
  };
  // What is being typed is only written over when the program has seen all of it and wants something else.
  const agree = () => {
    if (document.activeElement !== dom) dom.value = pretty();
    else if (told === typed && read() !== p.value && !(isNumber() && num(p.value) === read())) dom.value = p.value ?? '';
  };
  const prepare = () => {
    dom.id = id;
    dom.oninput = () => {
      typed += 1;
      const mine = typed;
      app.follow(p.onChange, read()).then(() => { told = Math.max(told, mine); if (told === typed) agree(); });
    };
    dom.onkeydown = (event) => {
      if (event.key !== 'Enter' || event.isComposing || !p.onEnter || p.lines) return;
      event.preventDefault();
      app.press(p.onEnter);
    };
    dom.onfocus = () => { if (isNumber()) { dom.value = p.value || ''; dom.select(); } };
    dom.onblur = () => { dom.value = pretty(); };
  };
  prepare();
  root.append(dom);
  return {
    dom: root,
    set: (props) => {
      p = props;
      const lines = num(p.lines) > 1;
      if ((dom.tagName === 'TEXTAREA') !== lines) {
        const next = el(lines ? 'textarea' : 'input', 'aa-input');
        dom.replaceWith(next);
        dom = next;
        prepare();
      }
      if (lines) dom.rows = clamp(num(p.lines), 2, 10); else { const type = p.type === 'date' ? 'date' : 'text'; if (dom.type !== type) dom.type = type; }
      if ((p.icon || '') !== shownIcon) { shownIcon = p.icon || ''; icon?.remove(); icon = shownIcon ? picture(shownIcon) : null; if (icon) root.prepend(icon); }
      dom.inputMode = isNumber() ? 'decimal' : 'text';
      dom.placeholder = p.placeholder ?? p.label ?? '';
      nameOf(dom, p.label, p.placeholder);
      flag(root, 'grow', p.grow);
      root.dataset.type = lines ? 'lines' : ['number', 'date'].includes(p.type) ? p.type : '';
      root.style.width = p.width ? `${Math.min(240, num(p.width, 96))}px` : '';
      agree();
    }
  };
}

function check(app) {
  const dom = button('aa-check');
  const [box, name, words, value] = [el('i'), el('span', 'aa-words'), el('span'), counter('aa-side')];
  box.append(mark(MARKS.tick));
  name.append(words);
  dom.append(box, name, value.dom);
  dom.setAttribute('role', 'checkbox');
  let p = {};
  dom.onclick = () => app.press(p.onChange, !p.checked);
  return {
    dom,
    set: (props) => {
      p = typeof props.value === 'boolean' ? { ...props, checked: props.checked ?? props.value, value: undefined } : props;
      words.textContent = p.label ?? '';
      value.set(p.value);
      flag(dom, 'strike', p.strike);
      dom.setAttribute('aria-checked', String(Boolean(p.checked)));
    }
  };
}

// `copy` puts a text on the clipboard, `ask` says something to the assistant in the person's name; both only when the person presses.
function pressButton(app) {
  const dom = button('aa-button');
  const words = el('span');
  dom.append(words);
  let p = {};
  let icon = null;
  let shown = '';
  let told = 0;
  const draw = (name) => {
    if (name === shown) return;
    shown = name;
    icon?.remove();
    icon = name ? picture(name) : null;
    if (icon) dom.prepend(icon);
  };
  const usual = () => p.icon || (p.ask ? 'arrow-up' : p.copy !== undefined ? 'copy' : '');
  dom.onclick = () => {
    if (p.onClick) app.press(p.onClick);
    if (p.ask) app.ask(String(p.ask));
    if (p.copy === undefined) return;
    void app.copy(String(p.copy)).then((done) => {
      if (!done) return;
      draw('check');
      clearTimeout(told);
      told = setTimeout(() => draw(usual()), 1400);
    });
  };
  return {
    dom,
    slot: words,
    set: (props) => {
      p = props;
      dom.hidden = Boolean(p.ask && !p.onClick && !app.canAsk);
      dom.dataset.kind = p.kind === 'primary' ? 'primary' : '';
      dom.disabled = Boolean(p.disabled);
      flag(dom, 'wide', p.wide);
      flag(dom, 'ask', p.ask);
      if (shown !== 'check' || !p.copy) draw(usual());
    },
    done: () => {
      const only = !words.textContent;
      flag(dom, 'only', only);
      if (only) nameOf(dom, p.label, p.icon); else dom.removeAttribute('aria-label');
    }
  };
}

function tile(app) {
  const dom = button('aa-tile');
  let p = {};
  dom.onclick = () => app.press(p.onClick);
  return {
    dom,
    slot: dom,
    set: (props) => {
      p = props;
      dom.disabled = Boolean(p.disabled);
      dom.setAttribute('aria-pressed', String(Boolean(p.selected)));
      flag(dom, 'good', p.good);
      flag(dom, 'wrong', p.wrong);
      dom.style.background = p.fill ? tone(p.fill) : '';
    }
  };
}

export const CONTROL_BLOCKS = { Stepper: stepper, Choice: choice, Select: select, Field: field, Check: check, Button: pressButton, Tile: tile };
