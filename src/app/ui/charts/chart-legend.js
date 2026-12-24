import { DEFAULT_DONUT_PALETTE, formatChartNumber } from './chart-utils.js';

/** The colours of a chart's series: the ones the chart names, or the app's own. */
export const seriesPalette = (chart) => (chart.colors?.palette?.length ? chart.colors.palette : DEFAULT_DONUT_PALETTE);
export const seriesColor = (chart, index) => { const palette = seriesPalette(chart); return palette[index % palette.length]; };

/** The names of the series with their colours, below the picture. `itemClass`: the class the pointer handling of that chart looks for. */
export function createSeriesLegend(document, chart, { itemClass, totals = false } = {}) {
  const legend = document.createElement('div');
  legend.className = 'ac-chart-legend ac-chart-stacked-legend';
  chart.series.forEach((series, seriesIndex) => {
    const item = document.createElement('div');
    const swatch = document.createElement('span');
    const label = document.createElement('span');
    const total = chart.data.reduce((sum, row) => sum + (row[series.key] ?? 0), 0);
    item.className = `ac-chart-legend-item ${itemClass}`;
    item.dataset.chartIndex = String(seriesIndex);
    item.dataset.chartSeriesIndex = String(seriesIndex);
    item.dataset.chartInteractive = 'true';
    item.tabIndex = 0;
    item.setAttribute('role', 'button');
    item.setAttribute('aria-label', totals ? `${series.label}: ${formatChartNumber(total)}${chart.unit ? ` ${chart.unit}` : ''}` : series.label);
    swatch.className = 'ac-chart-legend-swatch';
    swatch.style.backgroundColor = seriesColor(chart, seriesIndex);
    label.className = 'ac-chart-legend-label';
    label.textContent = series.label;
    item.append(swatch, label);
    legend.appendChild(item);
  });
  return legend;
}

/** A picture with the names of its series below it; the picture alone for a chart with one set of values. */
export function withSeriesLegend(document, chart, svg, options) {
  if (!chart.series) return svg;
  const container = document.createElement('div');
  container.className = 'ac-chart-stacked-layout';
  container.append(svg, createSeriesLegend(document, chart, options));
  return container;
}
