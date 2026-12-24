// The blocks to read: titles, words, figures.

import { tone, inkOn } from './colours.js';
import { clamp, counter, el, fill, flag, headline, num, swatch } from './dom.js';
import { picture } from './icons.js';
import { photo } from './photo.js';

const still = (make) => () => { const dom = make(); return { dom, slot: dom, set: () => {} }; };

export const TEXT_BLOCKS = {
  // Words a model puts between HTML marks out of habit: they stay in their line, the marks mean nothing here.
  Inline: still(() => el('span')),
  Title: () => {
    const dom = el('div', 'aa-title');
    const [name, note] = [headline('aa-title-words'), el('div', 'aa-note')];
    dom.append(name, note);
    return { dom, slot: name, set: (p) => { fill(note, p.note); flag(dom, 'center', p.align === 'center'); } };
  },
  Heading: () => {
    const dom = el('div', 'aa-heading');
    const [name, aside] = [headline('aa-heading-words', 4), counter('aa-aside')];
    dom.append(name, aside.dom);
    let beside = '';
    return {
      dom,
      slot: name,
      set: (p) => { beside = typeof p.aside === 'string' || typeof p.aside === 'number' ? String(p.aside) : ''; aside.set(beside); aside.dom.hidden = !beside; },
      done: () => { if (beside === name.textContent) aside.dom.hidden = true; }
    };
  },
  Text: () => {
    const dom = el('div', 'aa-text'); // not a <p>: the page gives those a colour of its own
    return {
      dom,
      slot: dom,
      set: (p) => {
        dom.dataset.size = ['small', 'large'].includes(p.size) ? p.size : '';
        flag(dom, 'muted', p.tone === 'muted');
        flag(dom, 'center', p.align === 'center');
        dom.style.color = p.color ? tone(p.color) : '';
        dom.style.minHeight = p.lines ? `${clamp(num(p.lines), 1, 6)}lh` : '';
      }
    };
  },
  Big: () => {
    const dom = el('div', 'aa-big');
    const [name, value, note] = [el('div', 'aa-label'), counter('aa-value', true), el('div', 'aa-note')];
    const [line, words] = [swatch(), el('span')];
    name.append(line, words);
    dom.append(name, value.dom, note);
    return {
      dom,
      set: (p) => {
        line.dataset.kind = p.line || '';
        line.hidden = !p.line;
        words.textContent = p.label ?? '';
        name.hidden = !p.label;
        value.set(p.value);
        fill(note, p.note);
        flag(dom, 'center', p.align === 'center');
        flag(dom, 'accent', p.accent);
      }
    };
  },
  Icon: () => {
    const dom = el('span', 'aa-icon');
    let shown = '';
    return {
      dom,
      set: (p) => {
        if (p.name !== shown) { shown = p.name; dom.replaceChildren(picture(p.name) || picture('circle')); }
        dom.style.setProperty('--size', `${clamp(num(p.size, 20), 12, 120)}px`);
        dom.style.color = p.color ? tone(p.color) : '';
      }
    };
  },
  Badge: () => {
    const dom = el('span', 'aa-badge');
    return {
      dom,
      slot: dom,
      set: (p) => {
        dom.dataset.tone = ['good', 'bad', 'accent'].includes(p.tone) ? p.tone : '';
        dom.style.background = p.fill ? tone(p.fill) : '';
        dom.style.color = p.fill ? inkOn(p.fill) : '';
      }
    };
  },
  Item: () => {
    const dom = el('div', 'aa-item');
    const [name, value] = [el('span', 'aa-words'), counter('aa-side')];
    dom.append(name, value.dom);
    return { dom, set: (p) => { name.textContent = p.label ?? ''; value.set(p.value); flag(dom, 'strong', p.strong); } };
  },
  Points: (app) => {
    const between = /^(?:zh|ja)/.test(app.language) ? '：' : ': ';
    const dom = el('ul', 'aa-points');
    return {
      dom,
      set: (p) => dom.replaceChildren(...(Array.isArray(p.items) ? p.items : []).map((item) => {
        const [name, text] = Array.isArray(item) ? item : [item?.label ?? item?.title ?? item, item?.note ?? item?.text];
        const row = el('li');
        row.append(el('span', 'aa-strong', String(name ?? '')), text ? `${between}${text}` : '');
        return row;
      }))
    };
  },
  // Where the times are clock times, the distance between two of them on the page is the time between them.
  Timeline: (app) => {
    const dom = el('div', 'aa-time');
    let rows = [];
    const minutes = (text) => { const found = /^(\d{1,2}):(\d{2})$/.exec(String(text)); return found ? found[1] * 60 + Number(found[2]) : null; };
    const make = () => {
      const row = el('div', 'aa-moment');
      const [when, words, title, note] = [counter('aa-when'), el('div'), el('div', 'aa-moment-title'), el('div', 'aa-note')];
      words.append(title, note);
      row.append(when.dom, el('i'), words);
      return { row, when, title, note, photo: null };
    };
    return {
      dom,
      set: (p) => {
        const items = Array.isArray(p.items) ? p.items : [];
        const at = items.map((item) => minutes(item?.time));
        const known = at.length > 1 && at.every((value, i) => value !== null && (!i || value >= at[i - 1]));
        const longest = known ? Math.max(1, ...at.slice(1).map((value, i) => value - at[i])) : 1;
        const wide = Math.max(0, ...items.map((item) => [...String(item?.time ?? '')].reduce((sum, letter) => sum + (letter > '\u2e80' ? 16 : letter === ' ' ? 5 : 9.4), 0)));
        dom.style.setProperty('--when', `${Math.round(clamp(wide + 2, 46, 104))}px`);
        if (rows.length !== items.length) { rows = items.map(make); dom.replaceChildren(...rows.map((one) => one.row)); }
        items.forEach((item, i) => {
          const { row, when, title, note } = rows[i];
          // A stop may have its picture, small beside its words.
          if (item?.find && !rows[i].photo) { rows[i].photo = photo(app, (shown) => flag(row, 'pictured', shown)); row.append(rows[i].photo.dom); }
          rows[i].photo?.set({ find: item?.find ?? '', alt: item?.title ?? item?.label, words: false, ratio: 'square' });
          const gap = known ? 14 + ((at[i + 1] - at[i]) / longest) * 40 : 20;
          when.set(item?.time);
          title.textContent = item?.title ?? item?.label ?? '';
          fill(note, item?.note);
          flag(row, 'strong', item?.strong);
          row.style.setProperty('--gap', i === items.length - 1 ? '0px' : `${gap}px`);
        });
      }
    };
  }
};
