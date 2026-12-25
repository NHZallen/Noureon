// The blocks with pictures from the web (docs/superpowers/specs/2026-12-24-intelligent-ui-design.md, §8 and §23). Without a picture the words that came with it, and what can be
// pressed, stay.

import { button, calmMotion, chosenMark, clamp, el, fill, flag, mark, MARKS, num, pressable } from './dom.js';
import { photo } from './photo.js';

const wordsOf = (p) => p.title ?? p.label ?? p.name ?? '';

export const PICTURE_BLOCKS = {
  // Something to press is still something to press: without a picture it shows its name instead.
  Photo: (app) => {
    const dom = el('div', 'aa-photo-place');
    const tile = button('aa-tile');
    let p = {};
    let there = false;
    const settle = () => { tile.hidden = there || !p.onClick; dom.hidden = !there && !p.onClick; dom.closest('.aa-gallery')?.recount?.(); };
    const picture = photo(app, (shown) => { there = shown; settle(); });
    tile.onclick = () => app.press(p.onClick);
    dom.append(picture.dom, tile);
    return {
      dom,
      set: (props) => {
        p = props;
        tile.textContent = p.label || p.alt || p.find || '';
        tile.setAttribute('aria-pressed', String(Boolean(p.selected)));
        picture.set(p);
        settle();
      }
    };
  },
  Media: (app) => {
    const dom = el('div', 'aa-media');
    const said = el('div', 'aa-media-words');
    const [title, text, note] = [el('div', 'aa-media-title'), el('div'), el('div', 'aa-note')];
    const picture = photo(app, (shown) => flag(dom, 'pictured', shown));
    said.append(title, text, note);
    dom.append(picture.dom, said, chosenMark());
    return {
      dom,
      slot: text,
      set: (p) => {
        const size = ['small', 'medium'].includes(p.size) ? p.size : '';
        picture.set({ find: p.find ?? '', alt: wordsOf(p), words: false, ratio: size ? 'square' : p.ratio });
        fill(title, wordsOf(p));
        fill(note, p.note);
        dom.dataset.size = size;
        flag(dom, 'top', p.top);
        flag(dom, 'pick', p.onClick);
        pressable(dom, p.onClick ? () => app.press(p.onClick) : null);
        if (p.onClick) dom.setAttribute('aria-pressed', String(Boolean(p.selected)));
      }
    };
  },
  // A row to swipe through. With a mouse, pictures that are only looked at stand there one at a time, as large as the panel, with an arrow on each side (`data-one`, answer-apps-pictures.css;
  // Allen, 2026-12-25); what is chosen among is still seen together.
  Gallery: (app) => {
    const dom = el('div', 'aa-gallery');
    const slot = el('div', 'aa-strip');
    const [back, on] = [['back', app.words.previous], ['on', app.words.next]].map(([name, words]) => { const node = button('aa-turn'); node.dataset.way = name; node.append(mark(MARKS[name])); node.setAttribute('aria-label', words); return node; });
    dom.append(slot, back, on);
    let p = {};
    let aim = null; // the picture on its way: a second press goes one further, not one from where the first has come to
    const shown = () => [...slot.children].filter((node) => !node.hidden);
    const see = () => {
      const pictures = shown();
      flag(dom, 'one', !p.each && pictures.length > 1 && pictures.every((node) => node.matches('.aa-photo-place') && !node.querySelector('[data-pick]')));
      back.hidden = slot.scrollLeft < 8;
      on.hidden = slot.scrollLeft > slot.scrollWidth - slot.clientWidth - 8;
    };
    for (const kind of ['pointerdown', 'wheel', 'focusin']) dom.addEventListener(kind, () => flag(slot, 'touched', true), { passive: true });
    for (const kind of ['wheel', 'scrollend']) slot.addEventListener(kind, () => { aim = null; }, { passive: true });
    const go = (way) => {
      const pictures = shown();
      const isOne = pictures.length > 1 && getComputedStyle(slot).getPropertyValue('--one').trim() === '1';
      const behavior = calmMotion() ? 'auto' : 'smooth';
      if (!isOne) { slot.scrollBy({ left: way * slot.clientWidth * 0.7, behavior }); return; }
      const step = pictures[1].offsetLeft - pictures[0].offsetLeft;
      aim = clamp((aim ?? Math.round(slot.scrollLeft / step)) + way, 0, pictures.length - 1);
      slot.scrollTo({ left: aim * step, behavior });
    };
    back.onclick = () => go(-1);
    on.onclick = () => go(1);
    slot.addEventListener('scroll', see, { passive: true });
    new ResizeObserver(see).observe(slot);
    dom.recount = see; // a picture was found, or was not
    return { dom, slot, set: (props) => { p = props; slot.style.setProperty('--each', p.each ? `${clamp(num(p.each), 56, 420)}px` : ''); }, done: see };
  },
  // Two or three things beside each other, line by line, a picture on top of each.
  Compare: (app) => {
    const dom = el('div', 'aa-compare');
    const tops = [];
    return {
      dom,
      set: (p) => {
        const items = (Array.isArray(p.items) ? p.items : []).slice(0, 3).map((item) => (item && typeof item === 'object' ? item : { name: item }));
        const rows = Array.isArray(p.rows) ? p.rows : [];
        const pictured = items.some((item) => item.find);
        dom.style.setProperty('--n', num(items.length, 1) || 1);
        tops.length = Math.min(tops.length, items.length);
        // One without a picture keeps its column.
        if (pictured) items.forEach((item, i) => { tops[i] ||= (() => { const place = el('div', 'aa-compare-top'); const picture = photo(app); place.append(picture.dom); return { place, picture }; })(); tops[i].picture.set({ find: item.find ?? '', alt: wordsOf(item), words: false, ratio: item.ratio }); });
        const next = [
          ...(pictured ? tops.map((one) => one.place) : []),
          ...items.map((item) => el('div', 'aa-compare-title', String(wordsOf(item)))),
          ...rows.flatMap((row) => {
            const [name, ...values] = Array.isArray(row) ? row : [row?.label, ...(row?.values || [])];
            return [el('div', 'aa-compare-name', String(name ?? '')), ...items.map((_item, i) => el('div', '', String(values[i] ?? '')))];
          })
        ];
        dom.replaceChildren(...next);
      }
    };
  }
};
