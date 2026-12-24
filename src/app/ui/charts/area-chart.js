import {
  appendSvgElement,
  createAxisTitles,
  createChartSvg,
  createGrid,
  createInteractionOverlay,
  createSmoothPathData,
  createZeroLine,
  getPlotBox,
  niceTicks
} from './chart-utils.js';
import { createXAxisLabels } from './chart-x-labels.js';
import { appendSetPath, appendSetPoints, createPointerClips, layoutContinuous } from './chart-continuous.js';
import { withSeriesLegend } from './chart-legend.js';

let areaChartId = 0;

export function renderAreaChart(document, chart, options = {}) {
  const svg = createChartSvg(document, { className: 'ac-chart-svg-area', labelledBy: options.labelledBy });
  const plotBox = getPlotBox();
  const { sets, yRange, yScale, positions, labels } = layoutContinuous(chart, { plotBox, includeZero: true });
  const base = yScale(0);

  createGrid(svg, { yTicks: niceTicks(yRange.min, yRange.max, 4), yScale, plotBox });
  createXAxisLabels(svg, labels, { plotBox, maxLabels: 6, positions, title: Boolean(chart.xLabel) });
  createAxisTitles(svg, chart, { plotBox });
  createInteractionOverlay(svg, { plotBox, className: 'ac-chart-area-hit-area' });
  if (yRange.min < 0) createZeroLine(svg, { y: base, plotBox });

  areaChartId += 1;
  const clips = createPointerClips(svg, 'area', areaChartId, plotBox);
  const layer = appendSvgElement(svg, 'g', { class: 'ac-chart-series ac-chart-area-series' });
  const parts = [['ac-chart-area-past', clips[0]], ['ac-chart-area-future is-faded', clips[1]]];
  sets.forEach((set) => {
    if (!set.points.length) return;
    const line = createSmoothPathData(set.points, plotBox);
    // The area ends at zero, so what is below zero hangs from it.
    const area = `${line} L ${set.points.at(-1).x} ${base} L ${set.points[0].x} ${base} Z`;
    parts.forEach(([className, clip]) => appendSetPath(layer, set, { class: `ac-chart-area-fill${set.color ? ' ac-chart-series-area' : ''} ${className}`, d: area, 'clip-path': clip }));
    parts.forEach(([className, clip]) => appendSetPath(layer, set, { class: `ac-chart-line ac-chart-area-line ${className}`, d: line, fill: 'none', 'clip-path': clip }));
  });
  sets.forEach((set) => appendSetPoints(layer, chart, set, 'ac-chart-area-point'));
  return withSeriesLegend(document, chart, svg, { itemClass: 'ac-chart-series-legend-item' });
}
