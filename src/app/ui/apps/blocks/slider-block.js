// A capsule on a line. It swells under the finger, gives a little at the ends and settles on its step when it is let go; the number beside it can be typed.

import { button, clamp, counter, drag, el, newId, num } from './dom.js';

/** Half the width of the capsule: the ends of the line are that far in. */
const HALF = 18.5;

export function slider(app) {
  const root = el('div', 'aa-slide');
  const head = el('div', 'aa-slide-head');
  const [name, shown, value, typed] = [el('span', 'aa-slide-name'), button('aa-shown'), counter('', true), el('input', 'aa-shown aa-typed')];
  shown.append(value.dom);
  typed.inputMode = 'decimal';
  typed.id = newId();
  typed.hidden = true;
  head.append(name, shown, typed);
  const rail = el('div', 'aa-rail');
  const [fill, stops, thumb] = [el('i', 'aa-rail-fill'), el('span', 'aa-stops'), el('i', 'aa-thumb')];
  rail.tabIndex = 0;
  rail.setAttribute('role', 'slider');
  rail.append(fill, stops, thumb);
  root.append(head, rail);

  let p = {};
  let last = null;
  let calm = 0;
  let wanted = null; // the value on its way to the program: shown before it has answered
  const range = () => [num(p.min), num(p.max, 100), num(p.step, 1) || 1];
  const now = () => wanted ?? num(p.value);
  const tidy = (raw) => { const [min, max, step] = range(); return Number(clamp(min + Math.round((raw - min) / step) * step, min, max).toFixed(6)); };
  const part = (of) => { const [min, max] = range(); return clamp((of - min) / (max - min || 1), 0, 1); };
  const paint = (at = part(now())) => rail.style.setProperty('--at', at);
  const change = (next) => {
    if (next === now()) return;
    wanted = next;
    app.follow(p.onChange, next).then(() => { if (wanted === next) { wanted = null; if (!rail.dataset.held) paint(); } });
  };
  // Between two steps the capsule stays with the finger; let go, it settles on the step.
  const move = (event, start) => {
    const [min, max] = range();
    const box = rail.getBoundingClientRect();
    const room = box.width - HALF * 2;
    if (start.offset === undefined) {
      const middle = box.left + HALF + part(now()) * room;
      start.offset = Math.abs(start.x - middle) < 34 ? start.x - middle : 0;
    }
    const raw = (event.clientX - start.offset - box.left - HALF) / room;
    const at = clamp(raw, 0, 1);
    const over = (raw - at) * room;
    const speed = last ? (event.clientX - last.x) / Math.max(1, event.timeStamp - last.t) : 0;
    last = { x: event.clientX, t: event.timeStamp };
    thumb.style.setProperty('--pull', `${Math.sign(over) * Math.min(7, Math.sqrt(Math.abs(over)))}px`);
    thumb.style.setProperty('--stretch', clamp(Math.abs(speed) * 0.09, 0, 0.16) - Math.min(0.12, Math.abs(over) / 400));
    clearTimeout(calm);
    calm = setTimeout(() => thumb.style.setProperty('--stretch', 0), 70);
    change(tidy(min + at * (max - min)));
    paint(at);
  };
  drag(rail, {
    move,
    end: () => { last = null; clearTimeout(calm); thumb.style.removeProperty('--pull'); thumb.style.removeProperty('--stretch'); paint(); },
    tap: (event, start) => { move(event, { ...start, offset: 0 }); paint(); }
  });
  rail.onkeydown = (event) => {
    const [min, max, step] = range();
    const by = { ArrowRight: step, ArrowUp: step, ArrowLeft: -step, ArrowDown: -step, PageUp: step * 10, PageDown: -step * 10 }[event.key];
    const next = by ? tidy(now() + by) : { Home: min, End: max }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    change(next);
    paint();
  };

  const close = (keep) => {
    if (typed.hidden) return;
    const raw = Number(typed.value.replace(/[^\d.-]/g, ''));
    const written = typed.value.trim() && Number.isFinite(raw);
    typed.hidden = true;
    shown.hidden = false;
    // A person may type more than the line reaches (a larger loan), within reason.
    if (keep && written) { const [min, max] = range(); change(clamp(raw, min, Math.max(max, Math.abs(max) * 10))); paint(); }
  };
  shown.onclick = () => {
    typed.style.width = `${Math.max(72, shown.offsetWidth)}px`;
    typed.value = String(now());
    shown.hidden = true;
    typed.hidden = false;
    typed.focus();
    typed.select();
  };
  typed.onblur = () => close(true);
  typed.onkeydown = (event) => { if (event.key === 'Enter' || event.key === 'Escape') { event.stopPropagation(); close(event.key === 'Enter'); shown.focus(); } };

  return {
    dom: root,
    set: (props) => {
      p = props;
      const [min, max, step] = range();
      const words = p.shown ?? p.value;
      name.textContent = p.label ?? '';
      value.set(words);
      const steps = Math.round((max - min) / step);
      const dots = steps > 0 && steps <= 12 ? steps + 1 : 0;
      if (stops.childElementCount !== dots) stops.replaceChildren(...Array.from({ length: dots }, () => el('i')));
      [...stops.children].forEach((node, i) => { node.dataset.on = i / steps <= part(now()) ? '1' : ''; });
      shown.setAttribute('aria-label', `${p.label || ''} ${words}`.trim());
      shown.title = app.words.typeValue;
      typed.setAttribute('aria-label', p.label || '');
      rail.setAttribute('aria-label', p.label || '');
      rail.setAttribute('aria-valuemin', min);
      rail.setAttribute('aria-valuemax', max);
      rail.setAttribute('aria-valuenow', now());
      rail.setAttribute('aria-valuetext', words ?? '');
      if (!rail.dataset.held) paint();
    }
  };
}
