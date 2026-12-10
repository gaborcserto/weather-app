import type { ChartConfiguration, ChartDataset, Plugin } from 'chart.js';

import type { Messages } from '../../../i18n/messages.en';
import { ForecastDay, ForecastMeasure } from '../forecast.types';

/** Series colours; both keep at least 3:1 against light and dark surfaces. */
const MAXIMUM_COLOR = '#c88221';
const MINIMUM_COLOR = '#368abb';
/** Translucent band between the daily high and low. */
const RANGE_FILL = '#82b8d533';
export const ICON_SIZE = 40;

export type ForecastChartConfiguration = ChartConfiguration<'line' | 'bar'>;

/** Presentation values read from the page when the chart is drawn. */
export interface ChartStyle {
  readonly text: string;
  readonly grid: string;
  readonly fontSize: number;
  readonly fontFamily: string;
  readonly reducedMotion: boolean;
}

export interface ForecastChartInput {
  readonly days: readonly ForecastDay[];
  readonly measure: ForecastMeasure;
  readonly text: Messages;
  readonly unitSymbol: string;
  readonly style: ChartStyle;
  /** Condition icons in day order, drawn above their columns. */
  readonly icons: readonly HTMLImageElement[];
  /** Localized number, used for the axis. */
  readonly formatNumber: (value: number) => string;
  /** Localized value with its unit, or the unavailable label. */
  readonly formatValue: (value: number | null, suffix: string) => string;
}

/** Builds the Chart.js configuration; free of side effects so each part can be tested. */
export function forecastChartConfiguration(input: ForecastChartInput): ForecastChartConfiguration {
  const temperature = input.measure === 'temperature';

  return {
    type: temperature ? 'line' : 'bar',
    data: {
      labels: input.days.map((day) => [day.label, day.dateLabel]),
      datasets: temperature
        ? temperatureDatasets(input.days, input.text)
        : precipitationDatasets(input.days, input.text),
    },
    options: chartOptions(input),
    plugins: [iconPlugin(input.icons)],
  };
}

/** Series name and localized value, such as "High: 12°C"; a gap shows the unavailable label. */
export function tooltipLabel(
  series: string | undefined,
  raw: unknown,
  unit: string,
  formatValue: ForecastChartInput['formatValue'],
): string {
  return `${series ?? ''}: ${formatValue(typeof raw === 'number' ? raw : null, unit)}`;
}

function temperatureDatasets(
  days: readonly ForecastDay[],
  text: Messages,
): ChartDataset<'line' | 'bar'>[] {
  return [
    {
      type: 'line',
      label: text.maximum,
      data: days.map((day) => day.maximum),
      borderColor: MAXIMUM_COLOR,
      backgroundColor: RANGE_FILL,
      pointBackgroundColor: MAXIMUM_COLOR,
      fill: '+1',
    },
    {
      type: 'line',
      label: text.minimum,
      data: days.map((day) => day.minimum),
      borderColor: MINIMUM_COLOR,
      backgroundColor: MINIMUM_COLOR,
    },
  ];
}

function precipitationDatasets(
  days: readonly ForecastDay[],
  text: Messages,
): ChartDataset<'line' | 'bar'>[] {
  return [
    {
      type: 'bar',
      label: text.precipitation,
      data: days.map((day) => day.precipitation),
      backgroundColor: MINIMUM_COLOR,
      borderRadius: 4,
      maxBarThickness: 28,
    },
  ];
}

function chartOptions(input: ForecastChartInput): ForecastChartConfiguration['options'] {
  const { days, style } = input;
  const temperature = input.measure === 'temperature';
  const unit = temperature ? input.unitSymbol : ' mm';
  const font = { size: style.fontSize, family: style.fontFamily };

  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: style.reducedMotion ? false : { duration: 300 },
    layout: { padding: { top: ICON_SIZE + 10 } },
    // Gaps are shown as gaps; missing values are never interpolated.
    spanGaps: false,
    elements: {
      line: { borderWidth: 2.5, tension: 0.3 },
      point: { radius: 3, hoverRadius: 5 },
    },
    plugins: {
      legend: { display: false },
      tooltip: {
        mode: 'index',
        intersect: false,
        titleFont: font,
        bodyFont: font,
        callbacks: {
          title: (items) => (items[0] ? days[items[0].dataIndex]?.condition : '') ?? '',
          label: (item) => tooltipLabel(item.dataset.label, item.raw, unit, input.formatValue),
        },
      },
    },
    scales: {
      x: {
        // Centres every day in its column, so edge days and their icons are never clipped.
        offset: true,
        grid: { display: false },
        border: { color: style.grid },
        ticks: { color: style.text, font, maxRotation: 0, autoSkip: false },
      },
      y: {
        beginAtZero: !temperature,
        grid: { color: style.grid },
        border: { display: false },
        ticks: {
          color: style.text,
          font,
          precision: 0,
          callback: (value) => `${input.formatNumber(Number(value))}${temperature ? '°' : ''}`,
        },
      },
    },
  };
}

/** Draws each day's condition icon above its column, sharing the category scale's positions. */
function iconPlugin(icons: readonly HTMLImageElement[]): Plugin<'line' | 'bar'> {
  return {
    id: 'forecastIcons',
    afterDraw(chart) {
      const scale = chart.scales['x'];

      icons.forEach((image, index) => {
        if (scale && image.complete && image.naturalWidth) {
          const x = scale.getPixelForValue(index) - ICON_SIZE / 2;
          chart.ctx.drawImage(image, x, chart.chartArea.top - ICON_SIZE - 4, ICON_SIZE, ICON_SIZE);
        }
      });
    },
  };
}
