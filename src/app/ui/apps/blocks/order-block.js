// Things in an order the person decides, by dragging the grip (or with the arrow keys on it).

import { button, clamp, el, fill } from './dom.js';
import { picture } from './icons.js';

const asItem = (item) => (item && typeof item === 'object' ? item : { label: item });

export function order(app) {
  const dom = el('div', 'aa-order');
  let p = { items: [] };
  let rows = [];
  const put = (from, to) => {
    if (from === to || to < 0 || to >= p.items.length) return;
    const next = [...p.items];
    next.splice(to, 0, next.splice(from, 1)[0]);
    app.press(p.onChange, next);
  };

  const makeRow = () => {
    const row = el('div', 'aa-order-row');
    const [place, text, label, note, side, grip] = [el('span', 'aa-place'), el('div', 'aa-words'), el('div'), el('div', 'aa-note'), el('span', 'aa-side'), button('aa-grip')];
    grip.append(picture('grip-vertical'));
    text.append(label, note);
    row.append(place, text, side, grip);
    const one = { row, place, label, note, side, grip };
    let start = null;
    let to = 0;
    grip.onpointerdown = (event) => {
      const from = rows.indexOf(one);
      start = { y: event.clientY, from, tops: rows.map((other) => other.row.offsetTop), high: row.offsetHeight };
      to = from;
      grip.setPointerCapture(event.pointerId);
      row.dataset.held = '1';
      dom.dataset.moving = '1';
    };
    grip.onpointermove = (event) => {
      if (!start) return;
      const { from, tops, high } = start;
      const y = clamp(event.clientY - start.y, tops[0] - tops[from], tops.at(-1) - tops[from]);
      row.style.transform = `translateY(${y}px) scale(1.02)`;
      // The others make room when the middle of the row has gone about a third into them.
      const middle = tops[from] + y + high / 2;
      const under = tops.reduce((best, top, i) => (i === 0 || middle > top + (i > from ? high * 0.35 : high * 0.65) ? i : best), 0);
      to = y >= 0 ? Math.max(under, from) : Math.min(under, from);
      rows.forEach((other, i) => {
        if (other === one) return;
        const by = i > from && i <= to ? -high : i < from && i >= to ? high : 0;
        other.row.style.transform = by ? `translateY(${by}px)` : '';
      });
    };
    const stop = () => {
      if (!start) return;
      const { from } = start;
      start = null;
      delete row.dataset.held;
      delete dom.dataset.moving;
      rows.forEach((other) => { other.row.style.transform = ''; });
      put(from, to);
    };
    grip.onpointerup = stop;
    grip.onpointercancel = stop;
    grip.onkeydown = (event) => {
      const by = { ArrowUp: -1, ArrowDown: 1 }[event.key];
      if (!by) return;
      event.preventDefault();
      event.stopPropagation();
      const from = rows.indexOf(one);
      put(from, from + by);
      rows[clamp(from + by, 0, rows.length - 1)].grip.focus();
    };
    return one;
  };

  return {
    dom,
    set: (props) => {
      p = { ...props, items: Array.isArray(props.items) ? props.items : [] };
      if (rows.length !== p.items.length) { rows = p.items.map(makeRow); dom.replaceChildren(...rows.map((one) => one.row)); }
      p.items.forEach((item, i) => {
        const one = rows[i];
        const { label, name, title, note, value } = asItem(item);
        const words = String(label ?? name ?? title ?? '');
        one.place.textContent = i + 1;
        one.label.textContent = words;
        fill(one.note, note);
        fill(one.side, value);
        one.grip.setAttribute('aria-label', `${app.words.move} ${words}`);
        one.grip.hidden = !p.onChange;
      });
    }
  };
}
