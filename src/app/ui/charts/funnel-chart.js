import {
  CHART_VIEWBOX, NARROW_PICTURE, appendSvgElement, createChartSvg, formatChartNumber, getPrimaryColor
} from './chart-utils.js';
import { estimateTextWidth } from './chart-x-labels.js';

export function renderFunnelChart(document, chart, options = {}) {
  const svg = createChartSvg(document, { className: 'ac-chart-svg-funnel', labelledBy: options.labelledBy });
  const max = Math.max(...chart.data.map((row) => row.value), 1);
  const centerX = CHART_VIEWBOX.width / 2;
  const top = NARROW_PICTURE ? 8 : 24;
  const availableHeight = CHART_VIEWBOX.height - (NARROW_PICTURE ? 16 : 52);
  const stageHeight = availableHeight / chart.data.length;
  const maxWidth = CHART_VIEWBOX.width - (NARROW_PICTURE ? 8 : 120);
  const widthFor = (value) => Math.max(0.24, value / max) * maxWidth;
  const layer = appendSvgElement(svg, 'g', { class: 'ac-chart-series ac-chart-funnel-series' });

  chart.data.forEach((row, index) => {
    const y = top + index * stageHeight;
    const topWidth = widthFor(row.value);
    const bottomWidth = widthFor(chart.data[index + 1]?.value ?? row.value * 0.82);
    const points = [
      `${centerX - topWidth / 2},${y + 2}`,
      `${centerX + topWidth / 2},${y + 2}`,
      `${centerX + bottomWidth / 2},${y + stageHeight - 2}`,
      `${centerX - bottomWidth / 2},${y + stageHeight - 2}`
    ].join(' ');
    appendSvgElement(layer, 'polygon', {
      class: 'ac-chart-funnel-stage', points, fill: getPrimaryColor(chart),
      tabindex: 0,
      'data-chart-interactive': 'true', 'data-chart-index': index,
      'aria-label': `${row.label}: ${formatChartNumber(row.value)}${chart.unit ? ` ${chart.unit}` : ''}`
    });
    // Inside the stage when there is room, otherwise beside it.
    const text = `${row.label}  ${formatChartNumber(row.value)}`;
    const inside = Math.min(topWidth, bottomWidth) >= estimateTextWidth(text) + 12;
    const beside = centerX + Math.max(topWidth, bottomWidth) / 2 + 10;
    if (stageHeight >= 20 && (inside || beside + estimateTextWidth(text) <= CHART_VIEWBOX.width)) appendSvgElement(layer, 'text', {
      class: inside ? 'ac-chart-funnel-label' : 'ac-chart-axis-label ac-chart-funnel-beside', x: inside ? centerX : beside, y: y + stageHeight / 2 + 4,
      'text-anchor': inside ? 'middle' : 'start'
    }, text);
  });
  return svg;
}
