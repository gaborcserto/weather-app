import type { ChartConfiguration, ChartDataset, Plugin } from 'chart.js';

import type { Messages } from '../../../i18n/messages.en';
import { ForecastDay, ForecastMeasure } from '../forecast.types';
import { type LabelAnchor, temperatureLabels } from './temperature-labels';

/**
 * Series colours; both keep at least 3:1 against light and dark surfaces. Value labels use the
 * theme's text shades of the same hues (ChartStyle), which reach 4.5:1.
 */
const MAXIMUM_COLOR = '#c88221';
const MINIMUM_COLOR = '#368abb';
/** Translucent band between the daily high and low. */
const RANGE_FILL = '#82b8d533';
/**
 * Condition icons take most of their day's column up to this size. Meteocons draw inside generous
 * margins, so the visible symbol is about two thirds of the box.
 */
export const ICON_SIZE = 64;
const ICON_MINIMUM = 36;
const ICON_COLUMN_SHARE = 0.98;
/** Extra temperature range above and below the data, as a share of its span. */
const TEMPERATURE_GRACE = '25%';
/** Chart.js's default tooltip radius, kept, and shared with the shadow drawn under it. */
const TOOLTIP_RADIUS = 6;
/** The CSS --shadow-tooltip geometry, 0 4px 12px, in CSS pixels. */
const TOOLTIP_SHADOW = { offsetX: 0, offsetY: 4, blur: 12 };

export type ForecastChartConfiguration = ChartConfiguration<'line' | 'bar'>;

/** Presentation values read from the page when the chart is drawn. */
export interface ChartStyle {
  readonly text: string;
  readonly grid: string;
  readonly fontSize: number;
  readonly fontFamily: string;
  readonly reducedMotion: boolean;
  /** Soft outline that keeps the condition icons distinct from the panel. */
  readonly iconShadow: string;
  /** The panel surface, drawn as a thin halo behind value labels where they cross lines. */
  readonly surface: string;
  /** Text shades of the high and low series colours for the value labels. */
  readonly maximumLabel: string;
  readonly minimumLabel: string;
  /** The shared tooltip tokens, so the canvas tooltip matches the page's tooltips. */
  readonly tooltipBackground: string;
  readonly tooltipText: string;
  readonly tooltipShadow: string;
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
    plugins: [
      iconPlugin(input.icons, input.style.iconShadow),
      tooltipShadowPlugin(input.style),
      ...(temperature ? [temperatureLabelPlugin(input)] : []),
    ],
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
    layout: { padding: { top: ICON_SIZE + 8 } },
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
        cornerRadius: TOOLTIP_RADIUS,
        backgroundColor: style.tooltipBackground,
        titleColor: style.tooltipText,
        bodyColor: style.tooltipText,
        // The series markers sit on the tooltip surface, not on a white key background.
        multiKeyBackground: style.tooltipBackground,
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
        // Room above the highest and below the lowest temperature for their value labels.
        ...(temperature ? { grace: TEMPERATURE_GRACE } : {}),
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

/** Icon size for a day column: most of the column, so neighbouring icons never overlap. */
export function forecastIconSize(columnWidth: number): number {
  return Math.round(Math.min(ICON_SIZE, Math.max(ICON_MINIMUM, columnWidth * ICON_COLUMN_SHARE)));
}

/**
 * Draws each day's condition icon above its column, sharing the category scale's positions, and
 * centred in the space reserved above the plot so no icon is clipped. They are drawn with the
 * datasets, before the tooltip, so a tooltip reaching the icon row stays on top.
 */
function iconPlugin(icons: readonly HTMLImageElement[], shadow: string): Plugin<'line' | 'bar'> {
  return {
    id: 'forecastIcons',
    afterDatasetsDraw(chart) {
      const scale = chart.scales['x'];
      const { ctx, chartArea } = chart;

      if (!scale || icons.length === 0) {
        return;
      }

      const size = forecastIconSize(chartArea.width / icons.length);
      // Whole pixels keep every icon equally sharp at the same rendered size.
      const top = Math.round(chartArea.top - (ICON_SIZE + size) / 2 - 4);

      ctx.save();
      ctx.shadowColor = shadow;
      ctx.shadowBlur = 3;
      ctx.shadowOffsetY = 1;
      icons.forEach((image, index) => {
        if (image.complete && image.naturalWidth) {
          const left = Math.round(scale.getPixelForValue(index) - size / 2);

          ctx.drawImage(image, left, top, size, size);
        }
      });
      ctx.restore();
    },
  };
}

/**
 * Draws the tooltip's shadow as a shadowed copy of its surface just before Chart.js draws the
 * tooltip over it, so the text and markers carry no shadow of their own.
 */
function tooltipShadowPlugin(style: ChartStyle): Plugin<'line' | 'bar'> {
  return {
    id: 'forecastTooltipShadow',
    beforeTooltipDraw(chart, { tooltip }) {
      if (!tooltip.opacity) {
        return;
      }

      const { ctx } = chart;
      // Shadow lengths are in device pixels, which the canvas transform does not scale.
      const ratio = chart.currentDevicePixelRatio;

      ctx.save();
      ctx.globalAlpha = tooltip.opacity;
      ctx.shadowColor = style.tooltipShadow;
      ctx.shadowBlur = TOOLTIP_SHADOW.blur * ratio;
      ctx.shadowOffsetX = TOOLTIP_SHADOW.offsetX * ratio;
      ctx.shadowOffsetY = TOOLTIP_SHADOW.offsetY * ratio;
      ctx.fillStyle = style.tooltipBackground;
      ctx.beginPath();
      ctx.roundRect(tooltip.x, tooltip.y, tooltip.width, tooltip.height, TOOLTIP_RADIUS);
      ctx.fill();
      ctx.restore();
    },
  };
}

/** A temperature as its label, such as "−3°"; null when the value is missing. */
function temperatureText(value: number | null, input: ForecastChartInput): string | null {
  return value === null ? null : `${input.formatNumber(value)}°`;
}

/** The drawn points of a series; a missing value or an unplaced point has no anchor. */
function anchors(points: readonly { x: number; y: number }[], days: number): LabelAnchor[] {
  return Array.from({ length: days }, (_, day) => {
    const point = points[day];

    return point && Number.isFinite(point.x) && Number.isFinite(point.y)
      ? { x: point.x, y: point.y }
      : null;
  });
}

/**
 * Writes each day's high above its point and low below it in the series' text colours, after the
 * lines and before the tooltip. Placement and thinning are decided by `temperatureLabels`.
 */
function temperatureLabelPlugin(input: ForecastChartInput): Plugin<'line' | 'bar'> {
  const { days, style } = input;
  const maximumText = days.map((day) => temperatureText(day.maximum, input));
  const minimumText = days.map((day) => temperatureText(day.minimum, input));
  const height = Math.ceil(style.fontSize * 1.2);

  return {
    id: 'temperatureLabels',
    afterDatasetsDraw(chart) {
      const { ctx, chartArea } = chart;

      ctx.save();
      ctx.font = `700 ${style.fontSize}px ${style.fontFamily}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 3;
      ctx.strokeStyle = style.surface;

      const labels = temperatureLabels({
        maximum: anchors(chart.getDatasetMeta(0).data, days.length),
        minimum: anchors(chart.getDatasetMeta(1).data, days.length),
        maximumText,
        minimumText,
        columnWidth: chartArea.width / Math.max(1, days.length),
        measure: (text) => ctx.measureText(text).width,
        height,
        area: chartArea,
      });

      for (const { series, text, x, top } of labels) {
        const [left, y] = [Math.round(x), Math.round(top)];

        ctx.fillStyle = series === 'maximum' ? style.maximumLabel : style.minimumLabel;
        ctx.strokeText(text, left, y);
        ctx.fillText(text, left, y);
      }

      ctx.restore();
    },
  };
}
