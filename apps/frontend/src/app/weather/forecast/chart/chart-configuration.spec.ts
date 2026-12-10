import { describe, expect, it } from 'vitest';

import { en } from '../../../i18n/messages.en';
import { ForecastDay } from '../forecast.types';
import {
  ChartStyle,
  ForecastChartInput,
  forecastChartConfiguration,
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
