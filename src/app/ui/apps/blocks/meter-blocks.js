// The blocks that show how much: a bar, a ring, the parts of a whole, steps.

import { tone } from './colours.js';
import { clamp, counter, el, figure, fill, flag, num, svgEl } from './dom.js';

/** Gives a node as many children of a kind as there are things to show. */
const keepCount = (node, count, make) => {
  while (node.childElementCount > count) node.lastElementChild.remove();
  while (node.childElementCount < count) node.append(make());
};

export const METER_BLOCKS = {
  Steps: () => {
    const dom = el('div', 'aa-steps');
    dom.setAttribute('role', 'img');
    return {
      dom,
      set: (p) => {
        const total = clamp(Math.round(num(p.total, 1)), 1, 40);
        keepCount(dom, total, () => el('i'));
        [...dom.children].forEach((node, i) => flag(node, 'on', i < num(p.value)));
        dom.setAttribute('aria-label', `${num(p.value)} / ${total}`);
      }
    };
  },
  Bar: (app) => {
    const dom = el('div', 'aa-bar');
    const [head, name, shown, track, line, goal] = [el('div', 'aa-bar-head'), el('span'), counter('aa-side'), el('div', 'aa-track'), el('i'), el('span', 'aa-goal')];
    head.append(name, shown.dom);
    track.append(line, goal);
    dom.append(head, track);
    const told = (p) => {
      if (p.note !== undefined && p.note !== null) return p.note;
      const value = num(p.value);
      if (p.max === undefined || (num(p.max) === 1 && !p.unit)) return `${Math.round(value * 100)}%`;
      return `${figure(value, Math.abs(value) >= 100 || Number.isInteger(value) ? 0 : 1, app.language)}${p.unit ? ` ${p.unit}` : ''}`;
    };
    return {
      dom,
      set: (p) => {
        const part = (value) => `${clamp(num(value) / (num(p.max, 1) || 1), 0, 1) * 100}%`;
        name.textContent = p.label ?? '';
        // Without a name or a note it is only a line: the number stands somewhere else already.
        head.hidden = !p.label && !p.note;
        shown.set(told(p));
        line.style.width = part(p.value);
        line.style.background = p.fill ? tone(p.fill) : '';
        goal.hidden = p.mark === undefined;
        goal.style.left = part(p.mark);
        flag(dom, 'strong', p.strong);
      }
    };
  },
  Share: () => {
    const dom = el('div', 'aa-share');
    return {
      dom,
      set: (p) => {
        const parts = Array.isArray(p.parts) ? p.parts : [];
        keepCount(dom, parts.length, () => el('i'));
        flag(dom, 'coloured', parts.some((one) => one?.fill));
        parts.forEach((one, i) => {
          const node = dom.children[i];
          node.style.flexGrow = Math.max(0, num(one?.value));
          node.style.background = one?.fill ? tone(one.fill) : '';
          flag(node, 'strong', one?.strong);
        });
      }
    };
  },
  Ring: () => {
    const dom = el('div', 'aa-ring');
    const svg = svgEl('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true' });
    const [back, front] = ['aa-ring-back', 'aa-ring-front'].map((name) => svgEl('circle', { cx: 50, cy: 50, r: 46, class: name, pathLength: 100 }));
    svg.append(back, front);
    const [middle, label, note, slot] = [el('div', 'aa-ring-middle'), counter('aa-ring-value'), el('div', 'aa-note'), el('div', 'aa-ring-slot')];
    middle.append(label.dom, note, slot);
    dom.append(svg, middle);
    return {
      dom,
      slot,
      set: (p) => {
        const size = clamp(num(p.size, 150), 48, 300);
        const part = clamp(num(p.value) / (num(p.max, 1) || 1), 0, 1);
        front.style.strokeDashoffset = 100 - part * 100;
        front.style.opacity = part > 0.001 ? 1 : 0;
        front.style.stroke = p.color ? tone(p.color) : '';
        dom.style.width = `${size}px`;
        dom.style.setProperty('--thick', clamp(num(p.thick, size < 90 ? 9 : 5), 2, 16));
        label.set(p.label);
        label.dom.hidden = p.label === undefined;
        label.dom.style.fontSize = `${clamp(size / 4.6, 13, 48)}px`;
        fill(note, p.note);
      }
    };
  }
};
