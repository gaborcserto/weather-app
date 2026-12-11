import { describe, expect, it } from 'vitest';

import {
  LABEL_GAP,
  LABEL_OFFSET,
  type LabelAnchor,
  labelStep,
  type TemperatureLabel,
  type TemperatureLabelInput,
  temperatureLabels,
} from './temperature-labels';

/** Seven pixels per character, roughly the 13 px bold label font. */
const measure = (text: string): number => text.length * 7;
const HEIGHT = 16;
const AREA = { top: 100, bottom: 260 } as const;

/** Days evenly spaced across `columnWidth`, with the given high and low pixel heights. */
function input(
  highs: readonly (number | null)[],
  lows: readonly (number | null)[],
  columnWidth = 100,
  texts: { maximum?: readonly (string | null)[]; minimum?: readonly (string | null)[] } = {},
): TemperatureLabelInput {
  const anchor = (y: number | null, day: number): LabelAnchor =>
    y === null ? null : { x: columnWidth * (day + 0.5), y };

  return {
    maximum: highs.map(anchor),
    minimum: lows.map(anchor),
    maximumText: texts.maximum ?? highs.map((y) => (y === null ? null : '12°')),
    minimumText: texts.minimum ?? lows.map((y) => (y === null ? null : '-3°')),
    columnWidth,
    measure,
    height: HEIGHT,
    area: AREA,
  };
}

function overlapping(labels: readonly TemperatureLabel[]): boolean {
  return labels.some((first, index) =>
    labels.slice(index + 1).some((second) => {
      const horizontal =
        Math.abs(first.x - second.x) < (measure(first.text) + measure(second.text)) / 2;
      const vertical = first.top < second.top + HEIGHT && second.top < first.top + HEIGHT;

      return horizontal && vertical;
    }),
  );
}

describe('temperatureLabels', () => {
  it('puts each high above its point and each low below it', () => {
    const labels = temperatureLabels(input([150], [210]));

    expect(labels).toEqual([
      { series: 'maximum', day: 0, text: '12°', x: 50, top: 150 - LABEL_OFFSET - HEIGHT },
      { series: 'minimum', day: 0, text: '-3°', x: 50, top: 210 + LABEL_OFFSET },
    ]);
  });

  it('keeps negative temperatures as formatted, with their sign', () => {
    const labels = temperatureLabels(
      input([150, 160], [200, 220], 100, { maximum: ['-1°', '−4°'], minimum: ['-9°', '−12°'] }),
    );

    expect(labels.map(({ text }) => text)).toEqual(['-1°', '-9°', '−4°', '−12°']);
  });

  it('shows both labels for identical high and low values without overlap', () => {
    const labels = temperatureLabels(input([180], [180]));

    expect(labels).toHaveLength(2);
    expect(labels[0]?.top).toBe(180 - LABEL_OFFSET - HEIGHT);
    expect(labels[1]?.top).toBe(180 + LABEL_OFFSET);
    expect(overlapping(labels)).toBe(false);
  });

  it('separates closely positioned values in neighbouring days', () => {
    const labels = temperatureLabels(input([180, 182, 179, 181], [183, 184, 182, 185]));

    expect(labels).toHaveLength(8);
    expect(overlapping(labels)).toBe(false);
  });

  it('keeps labels inside the plot at its top and bottom edges', () => {
    const labels = temperatureLabels(input([AREA.top + 2], [AREA.bottom - 2]));

    expect(labels.map(({ top }) => top)).toEqual([AREA.top, AREA.bottom - HEIGHT]);
  });

  it('drops a low that clamping would push into its high in a very short plot', () => {
    const labels = temperatureLabels({
      ...input([110], [112]),
      area: { top: 100, bottom: 120 },
    });

    expect(labels.map(({ series }) => series)).toEqual(['maximum']);
  });

  it('gives missing values no label while keeping the others', () => {
    const labels = temperatureLabels(input([150, null], [210, 220]));

    expect(labels.map(({ series, day }) => `${series}${day}`)).toEqual([
      'maximum0',
      'minimum0',
      'minimum1',
    ]);
  });

  it('thins labels to an even step when columns are narrower than a label', () => {
    const highs = Array.from({ length: 14 }, () => 150);
    const lows = Array.from({ length: 14 }, () => 210);
    const labels = temperatureLabels(input(highs, lows, 20));

    expect(new Set(labels.map(({ day }) => day))).toEqual(new Set([0, 2, 4, 6, 8, 10, 12]));
    expect(overlapping(labels)).toBe(false);
  });

  it('draws nothing before the chart has a width', () => {
    expect(temperatureLabels(input([150], [210], 0))).toEqual([]);
  });
});

describe('labelStep', () => {
  // A four-character label such as "−12°" is 28 px wide in these tests.
  const texts = ['−12°', '8°'];

  it.each([
    ['seven days on a desktop panel', 180, 1],
    ['fourteen days on a desktop panel', 92, 1],
    ['fourteen days at the chart minimum width', 52, 1],
    ['columns narrower than a label and its gap', 30, 2],
    ['very narrow columns', 12, 3],
  ])('shows every %s day at step %#', (_, columnWidth, step) => {
    expect(labelStep(texts, columnWidth, measure)).toBe(step);
  });

  it('leaves at least the gap between neighbouring labels', () => {
    const width = 28 + LABEL_GAP;

    expect(labelStep(texts, width, measure)).toBe(1);
    expect(labelStep(texts, width - 1, measure)).toBe(2);
  });
});
