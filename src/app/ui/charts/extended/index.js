// The charts of NOU-256, loaded with the first of them on a page: how each is drawn and what it does when it is touched.
import { getBoundedTooltipPosition } from '../chart-interactions.js';
import { drawFor } from './kit.js';
import { renderBullet, renderBump, renderDumbbell, renderForecast, renderSlope } from './changes.js';
import { renderBeeswarm, renderCalendar, renderClock, renderLikert, renderProportional, renderSmallMultiples, renderTileMap, renderTimeline } from './places.js';
import { attachBreakdown, attachLinked, attachReadout, attachStory, renderBreakdown, renderLinked, renderMiniTable, renderReadout, renderStory } from './presenting.js';

const CHARTS = Object.freeze({
  dumbbell: [renderDumbbell],
  slope: [renderSlope],
  bump: [renderBump, attachBump],
  forecast: [renderForecast],
  bullet: [renderBullet],
  tilemap: [renderTileMap],
  clock: [renderClock],
  calendar: [renderCalendar],
  beeswarm: [renderBeeswarm],
  likert: [renderLikert],
  timeline: [renderTimeline],
  smallMultiples: [renderSmallMultiples],
  proportional: [renderProportional],
  breakdown: [renderBreakdown, attachBreakdown],
  story: [renderStory, attachStory],
  readout: [renderReadout, attachReadout],
  linked: [renderLinked, attachLinked],
  miniTable: [renderMiniTable]
});

export const EXTENDED_RENDERERS = Object.freeze(Object.fromEntries(Object.entries(CHARTS).map(([type, [render]]) => [type, (document, chart, options) => { drawFor(options?.room); return render(document, chart, options); }])));

// The name of a line in a ranking: that line stands out, drawn over the others.
function attachBump(article) {
  const pick = (event) => {
    const line = event.target.closest?.('[data-acx-pick]');
    if (!line || (event.type === 'keydown' && event.key !== 'Enter' && event.key !== ' ')) return;
    event.preventDefault();
    article.querySelectorAll('[data-acx-pick]').forEach((other) => { other.classList.toggle('is-on', other === line); other.setAttribute('aria-pressed', String(other === line)); });
    const names = line.parentNode.querySelector(':scope > text');
    line.parentNode.insertBefore(line, names);
    if (event.type === 'keydown') line.focus();
  };
  article.addEventListener('click', pick);
  article.addEventListener('keydown', pick);
}

// The name and the value of the part under the pointer, the finger or the focus.
function attachTips(article) {
  const document = article.ownerDocument;
  let tip = article.querySelector('.ac-chart-tooltip');
  if (!tip) {
    tip = document.createElement('div');
    tip.className = 'ac-chart-tooltip';
    tip.setAttribute('role', 'status');
    tip.hidden = true;
    article.append(tip);
  }
  let shown = null;
  const hide = () => {
    shown = null;
    tip.classList.remove('is-visible');
    tip.hidden = true;
  };
  const show = (event) => {
    const part = event.target.closest?.('[data-tip]');
    if (!part || !article.contains(part)) return hide();
    if (part !== shown) {
      const [title, ...rows] = JSON.parse(part.dataset.tip);
      tip.replaceChildren(...[['', title, true], ...rows].map(([name, value, strong]) => {
        const row = document.createElement('div');
        row.className = 'ac-chart-tooltip-row';
        [name && ['ac-chart-tooltip-label', name], [`ac-chart-tooltip-value${strong ? ' is-strong' : ''}`, value]].filter(Boolean).forEach(([className, text]) => { const node = document.createElement('span'); node.className = className; node.textContent = text; row.append(node); });
        return row;
      }));
      shown = part;
      tip.hidden = false;
    }
    const around = article.getBoundingClientRect();
    const place = part.getBoundingClientRect();
    const at = Number.isFinite(event.clientX) && event.type !== 'focusin' ? [event.clientX, event.clientY] : [place.left + place.width / 2, place.top + place.height / 2];
    const { left, top } = getBoundedTooltipPosition({ anchorX: at[0] - around.left, anchorY: at[1] - around.top, tooltipWidth: tip.offsetWidth, tooltipHeight: tip.offsetHeight, containerWidth: around.width, containerHeight: around.height });
    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
    tip.classList.add('is-visible');
  };
  article.addEventListener('pointermove', show);
  article.addEventListener('pointerdown', show);
  article.addEventListener('focusin', (event) => { if (event.target.matches?.(':focus-visible')) show(event); });
  article.addEventListener('focusout', hide);
  article.addEventListener('pointerleave', (event) => { if (event.pointerType !== 'touch') hide(); });
  article.addEventListener('keydown', (event) => { if (event.key === 'Escape') hide(); });
}

const ATTACHED = new WeakSet();
export function attachExtendedChart(article, chart) {
  if (!CHARTS[chart?.type] || ATTACHED.has(article)) return false;
  ATTACHED.add(article);
  article.dataset.chartInteractions = 'true';
  attachTips(article);
  CHARTS[chart.type][1]?.(article, chart);
  return true;
}
