import { describe, expect, it } from 'vitest';

import { en } from '../../../i18n/messages.en';
import { ForecastDay } from '../forecast.types';
import {
  ChartStyle,
  ForecastChartInput,
  forecastChartConfiguration,
  forecastIconSize,
  tooltipLabel,
} from './chart-configuration';

const days: ForecastDay[] = [
  {
    date: '2026-12-09',
    label: 'Wed',
    dateLabel: 'Dec 9',
    icon: 'rain',
    condition: 'Rain',
    maximum: 12,
    minimum: -3,
    precipitation: 1.5,
    probability: 80,
  },
  {
    date: '2026-12-10',
    label: 'Thu',
    dateLabel: 'Dec 10',
    icon: 'clear-day',
    condition: 'Clear',
    maximum: null,
    minimum: 2,
    precipitation: null,
    probability: null,
  },
];

const style: ChartStyle = {
  text: '#111111',
  grid: '#222222',
  fontSize: 13,
  fontFamily: 'sans-serif',
  reducedMotion: false,
  iconShadow: 'rgb(0 0 0 / 30%)',
  surface: '#ffffff',
  maximumLabel: '#9a5f12',
  minimumLabel: '#256f9c',
  tooltipBackground: '#000000',
  tooltipText: '#ffffff',
  tooltipShadow: 'rgb(0 0 0 / 25%)',
};

function configure(overrides: Partial<ForecastChartInput> = {}) {
  return forecastChartConfiguration({
    days,
    measure: 'temperature',
    text: en,
    unitSymbol: '°F',
    style,
    icons: [],
    formatNumber: (value) => `n${value}`,
    formatValue: (value, suffix) => (value === null ? 'n/a' : `${value}${suffix}`),
    ...overrides,
  });
}

describe('forecast chart configuration', () => {
  it('draws daily highs and lows as lines with a filled range for temperature', () => {
    const configuration = configure();

    expect(configuration.type).toBe('line');
    expect(configuration.data.labels).toEqual([
      ['Wed', 'Dec 9'],
      ['Thu', 'Dec 10'],
    ]);
    expect(configuration.data.datasets.map((dataset) => [dataset.label, dataset.data])).toEqual([
      ['High', [12, null]],
      ['Low', [-3, 2]],
    ]);
    expect(configuration.data.datasets[0]).toMatchObject({ fill: '+1' });
    expect(configuration.options?.scales?.['y']).toMatchObject({ beginAtZero: false });
  });

  it('draws precipitation as bars from zero', () => {
    const configuration = configure({ measure: 'precipitation' });

    expect(configuration.type).toBe('bar');
    expect(configuration.data.datasets.map((dataset) => [dataset.label, dataset.data])).toEqual([
      ['Precipitation', [1.5, null]],
    ]);
    expect(configuration.options?.scales?.['y']).toMatchObject({ beginAtZero: true });
  });

  it('applies the page style and disables animation for reduced motion', () => {
    const configuration = configure({ style: { ...style, reducedMotion: true } });
    const x = configuration.options?.scales?.['x'];

    expect(configuration.options?.animation).toBe(false);
    expect(x?.ticks).toMatchObject({ color: '#111111', font: { size: 13, family: 'sans-serif' } });
    expect(x?.border).toMatchObject({ color: '#222222' });
    expect(configure().options?.animation).toEqual({ duration: 300 });
  });

  it('labels tooltip values with their series and unit', () => {
    const formatValue = (value: number | null, suffix: string): string =>
      value === null ? 'n/a' : `${value}${suffix}`;

    expect(tooltipLabel('High', 12, '°F', formatValue)).toBe('High: 12°F');
    expect(tooltipLabel('High', null, '°F', formatValue)).toBe('High: n/a');
    expect(tooltipLabel(undefined, 1.5, ' mm', formatValue)).toBe(': 1.5 mm');
  });
});

type Point = { readonly x: number; readonly y: number };

/** Runs the label plugin against a recorded canvas with the given point positions. */
function drawLabels(
  configuration: ReturnType<typeof configure>,
  points: readonly (readonly Point[])[],
  width: number,
) {
  const plugin = configuration.plugins?.find(({ id }) => id === 'temperatureLabels');
  const drawn: { text: string; x: number; y: number; color: unknown }[] = [];
  const ctx = {
    fillStyle: '' as unknown,
    save: () => undefined,
    restore: () => undefined,
    strokeText: () => undefined,
    measureText: (text: string) => ({ width: text.length * 7 }),
    fillText(text: string, x: number, y: number) {
      drawn.push({ text, x, y, color: this.fillStyle });
    },
  };
  const chart = {
    ctx,
    chartArea: { top: 100, bottom: 260, left: 0, right: width, width, height: 160 },
    getDatasetMeta: (index: number) => ({ data: points[index] ?? [] }),
  };

  // The plugin reads only the canvas, plot area and point positions of this stand-in chart.
  (plugin?.afterDatasetsDraw as ((chart: unknown) => void) | undefined)?.(chart);

  return drawn;
}

/** Fourteen days with temperatures below zero, their points evenly spaced across `width`. */
function fortnight(width: number) {
  const column = width / 14;
  const forecast: ForecastDay[] = Array.from({ length: 14 }, (_, index) => ({
    date: `2026-12-${String(index + 9).padStart(2, '0')}`,
    label: 'Day',
    dateLabel: String(index),
    icon: 'snow',
    condition: 'Snow',
    maximum: index - 14,
    minimum: index - 20,
    precipitation: 0,
    probability: 0,
  }));
  const points = [150, 210].map((y) =>
    forecast.map((_, index) => ({ x: column * (index + 0.5), y })),
  );

  return { configuration: configure({ days: forecast }), points };
}

describe('temperature value labels', () => {
  it('writes highs and lows, negative values included, in the series text colours', () => {
    const points = [
      [
        { x: 50, y: 140 },
        { x: 150, y: Number.NaN },
      ],
      [
        { x: 50, y: 220 },
        { x: 150, y: 200 },
      ],
    ];

    expect(drawLabels(configure(), points, 200)).toEqual([
      { text: 'n12°', x: 50, y: 114, color: '#9a5f12' },
      { text: 'n-3°', x: 50, y: 230, color: '#256f9c' },
      { text: 'n2°', x: 150, y: 210, color: '#256f9c' },
    ]);
  });

  it('adds labels and their headroom only to the temperature chart, keeping tooltips', () => {
    const temperature = configure();
    const precipitation = configure({ measure: 'precipitation' });

    expect(temperature.plugins?.map(({ id }) => id)).toEqual([
      'forecastIcons',
      'forecastTooltipShadow',
      'temperatureLabels',
    ]);
    expect(precipitation.plugins?.map(({ id }) => id)).toEqual([
      'forecastIcons',
      'forecastTooltipShadow',
    ]);
    expect(temperature.options?.scales?.['y']).toMatchObject({ grace: '25%' });
    expect(precipitation.options?.scales?.['y']).not.toHaveProperty('grace');
    expect(temperature.options?.plugins?.tooltip).toMatchObject({
      mode: 'index',
      intersect: false,
    });
  });

  it('labels every day of fourteen when the chart keeps its minimum day width', () => {
    const { configuration, points } = fortnight(736);

    expect(drawLabels(configuration, points, 736)).toHaveLength(28);
  });

  it('thins fourteen-day labels to every other day in narrower columns', () => {
    const { configuration, points } = fortnight(420);
    const drawn = drawLabels(configuration, points, 420);

    expect(drawn.map(({ text }) => text)).toEqual(
      [0, 2, 4, 6, 8, 10, 12].flatMap((index) => [`n${index - 14}°`, `n${index - 20}°`]),
    );
  });
});

/** Runs the tooltip shadow plugin against a recorded canvas at the given device pixel ratio. */
function drawTooltipShadow(configuration: ReturnType<typeof configure>, opacity: number) {
  const plugin = configuration.plugins?.find(({ id }) => id === 'forecastTooltipShadow');
  const drawn: Record<string, unknown>[] = [];
  const ctx = {
    globalAlpha: 1,
    shadowColor: '',
    shadowBlur: 0,
    shadowOffsetX: Number.NaN,
    shadowOffsetY: 0,
    fillStyle: '' as unknown,
    save: () => undefined,
    restore: () => undefined,
    beginPath: () => undefined,
    roundRect: (...rect: number[]) => drawn.push({ rect }),
    fill() {
      drawn.push({
        alpha: this.globalAlpha,
        color: this.shadowColor,
        blur: this.shadowBlur,
        offsetX: this.shadowOffsetX,
        offsetY: this.shadowOffsetY,
        fill: this.fillStyle,
      });
    },
  };
  const tooltip = { opacity, x: 10, y: 20, width: 120, height: 48 };

  // The plugin reads only the canvas, pixel ratio and tooltip box of this stand-in chart.
  (plugin?.beforeTooltipDraw as ((chart: unknown, args: unknown) => void) | undefined)?.(
    { ctx, currentDevicePixelRatio: 2 },
    { tooltip },
  );

  return drawn;
}

describe('forecast chart tooltip', () => {
  it('takes the shared tooltip colours and keeps the default radius', () => {
    for (const measure of ['temperature', 'precipitation'] as const) {
      expect(configure({ measure }).options?.plugins?.tooltip).toMatchObject({
        cornerRadius: 6,
        backgroundColor: '#000000',
        titleColor: '#ffffff',
        bodyColor: '#ffffff',
        multiKeyBackground: '#000000',
      });
    }
  });

  it('draws the token shadow under the tooltip surface at the device pixel ratio', () => {
    expect(drawTooltipShadow(configure(), 0.5)).toEqual([
      { rect: [10, 20, 120, 48, 6] },
      {
        alpha: 0.5,
        color: 'rgb(0 0 0 / 25%)',
        blur: 24,
        offsetX: 0,
        offsetY: 8,
        fill: '#000000',
      },
    ]);
    expect(drawTooltipShadow(configure(), 0)).toEqual([]);
  });

  it('draws the condition icons with the datasets, so none covers the tooltip', () => {
    const icons = configure().plugins?.find(({ id }) => id === 'forecastIcons');

    expect(icons).toHaveProperty('afterDatasetsDraw');
    expect(icons).not.toHaveProperty('afterDraw');
  });
});

describe('forecast icon size', () => {
  it('fills most of a day column between a legible minimum and the reserved maximum', () => {
    expect(forecastIconSize(200)).toBe(64);
    expect(forecastIconSize(50)).toBe(49);
    expect(forecastIconSize(20)).toBe(36);
  });
});
