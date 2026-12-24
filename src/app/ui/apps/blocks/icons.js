// The icon for a name a model wrote. Models know Lucide's names, older ones too, and sometimes just say what they mean.

import { svgEl } from './dom.js';
import { ICON_DATA } from './icon-data.js';

const MEANT = Object.freeze({
  home: 'house', edit: 'pencil', edit2: 'pencil', close: 'x', delete: 'trash-2', trash: 'trash-2', cart: 'shopping-cart', alert: 'triangle-alert', warning: 'triangle-alert',
  'alert-triangle': 'triangle-alert', 'alert-circle': 'circle-alert', 'bar-chart': 'chart-column', 'line-chart': 'chart-line', 'pie-chart': 'chart-pie', stop: 'square',
  time: 'clock', person: 'user', question: 'circle-help', reset: 'rotate-ccw', restart: 'rotate-ccw', refresh: 'refresh-cw', location: 'map-pin', undo: 'undo-2',
  tree: 'tree-pine', seat: 'armchair', money: 'coins', done: 'circle-check', sound: 'volume-2', volume: 'volume-2', bread: 'croissant', next: 'skip-forward', train: 'train-front',
  food: 'utensils', restaurant: 'utensils'
});

/** The drawing of an icon, or null when there is none by that name. */
export function picture(name) {
  const asked = String(name || '');
  // "check-circle" was turned into "circle-check" between two versions of Lucide.
  const turned = asked.replace(/^(.+)-(circle|square)$/, '$2-$1');
  const key = [asked, turned, MEANT[asked]].find((one) => one && Object.hasOwn(ICON_DATA, one));
  if (!key) return null;
  const svg = svgEl('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', class: 'aa-picto' });
  for (const part of ICON_DATA[key]) svg.append(typeof part === 'string' ? svgEl('path', { d: part }) : svgEl(part[0], part[1]));
  return svg;
}
