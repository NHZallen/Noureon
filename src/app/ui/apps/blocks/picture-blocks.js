// The blocks with pictures from the web. Looking them up comes with a later step (docs/superpowers/specs/2026-12-24-intelligent-ui-design.md, §8 and §14): until then, and always
// for a person without a search key, there is no picture and no empty frame either; the words that came with it, and what can be pressed, stay.

import { button, el, fill, flag, num, pressable } from './dom.js';

const wordsOf = (p) => p.title ?? p.label ?? p.name ?? '';

export const PICTURE_BLOCKS = {
  // Something to press is still something to press: it shows its name instead of the picture.
  Photo: (app) => {
    const dom = button('aa-tile');
    let p = {};
    dom.onclick = () => app.press(p.onClick);
    return {
      dom,
      set: (props) => {
        p = props;
        dom.hidden = !p.onClick;
        dom.textContent = p.label || p.find || '';
        dom.setAttribute('aria-pressed', String(Boolean(p.selected)));
      }
    };
  },
  Media: (app) => {
    const dom = el('div', 'aa-media');
    const [title, text, note] = [el('div', 'aa-media-title'), el('div'), el('div', 'aa-note')];
    dom.append(title, text, note);
    return {
      dom,
      slot: text,
      set: (p) => {
        fill(title, wordsOf(p));
        fill(note, p.note);
        flag(dom, 'pick', p.onClick);
        pressable(dom, p.onClick ? () => app.press(p.onClick) : null);
        if (p.onClick) dom.setAttribute('aria-pressed', String(Boolean(p.selected)));
      }
    };
  },
  Gallery: () => { const dom = el('div', 'aa-gallery'); return { dom, slot: dom, set: () => {}, done: () => { dom.hidden = [...dom.children].every((node) => node.hidden); } }; },
  // Two or three things beside each other, line by line.
  Compare: () => {
    const dom = el('div', 'aa-compare');
    return {
      dom,
      set: (p) => {
        const items = (Array.isArray(p.items) ? p.items : []).slice(0, 3);
        const rows = Array.isArray(p.rows) ? p.rows : [];
        dom.style.setProperty('--n', num(items.length, 1) || 1);
        dom.replaceChildren(
          ...items.map((item) => el('div', 'aa-compare-title', String(typeof item === 'object' ? wordsOf(item || {}) : item))),
          ...rows.flatMap((row) => {
            const [name, ...values] = Array.isArray(row) ? row : [row?.label, ...(row?.values || [])];
            return [el('div', 'aa-compare-name', String(name ?? '')), ...items.map((_item, i) => el('div', '', String(values[i] ?? '')))];
          })
        );
      }
    };
  }
};
