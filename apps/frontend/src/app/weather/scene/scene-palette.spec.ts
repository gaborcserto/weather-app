import { describe, expect, it } from 'vitest';

import { paletteProperties, scenePalette } from './scene-palette';
import type { WeatherScene } from './weather-scene';

/** The hero's type is white in every scene (current.scss). */
const WHITE = '#ffffff';

const SCENES: readonly WeatherScene[] = [
  'clear',
  'partly',
  'overcast',
  'fog',
  'rain',
  'snow',
  'storm',
];

/** Whether every channel of `colour` is at most the same channel of `limit`. */
function atMost(colour: string, limit: string): boolean {
  return [1, 3, 5].every(
    (start) =>
      Number.parseInt(colour.slice(start, start + 2), 16) <=
      Number.parseInt(limit.slice(start, start + 2), 16),
  );
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16) / 255);
  const [red = 0, green = 0, blue = 0] = channels.map((value) =>
    value <= 0.039_28 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
  );

  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(first: string, second: string): number {
  const [lighter, darker] = [luminance(first), luminance(second)].sort((a, b) => b - a);

  return ((lighter ?? 0) + 0.05) / ((darker ?? 0) + 0.05);
}

const variants = SCENES.flatMap((scene) =>
  [false, true].flatMap((night) =>
    [false, true].map((heavy) => ({
      scene,
      night,
      heavy,
      label: `${scene} n=${night} h=${heavy}`,
    })),
  ),
);

describe('scene palettes', () => {
  it.each(variants)(
    'keeps white hero text readable on the open sky of $label',
    ({ scene, night, heavy }) => {
      const palette = scenePalette(scene, { night, heavy });
      const [top, middle] = palette.sky;
      const nearest = palette.hills[3];

      // The scene colours carry the contrast: the small top-line label sits on the zenith and the
      // calendar labels on the nearest slope (4.5:1); the reading is large type on the middle sky
      // (3:1). Passing clouds are capped by the scrim, whose composite the browser audit measures.
      for (const background of [top, ...nearest]) {
        expect(contrast(WHITE, background)).toBeGreaterThanOrEqual(4.5);
      }
      expect(contrast(WHITE, middle)).toBeGreaterThanOrEqual(3);
      // The extremes sit on the sky just above the hills.
      expect(contrast(WHITE, palette.sky[2])).toBeGreaterThanOrEqual(3);
    },
  );

  it.each(variants)('caps clouds behind text without tinting the open sky of $label', (variant) => {
    const palette = scenePalette(variant.scene, variant);
    const properties = paletteProperties(palette);
    const ceiling = properties['--ceiling'] ?? '';
    const label = properties['--ceiling-label'] ?? '';
    const [top, middle] = palette.sky;

    expect(contrast(WHITE, ceiling)).toBeGreaterThanOrEqual(3);
    expect(contrast(WHITE, label)).toBeGreaterThanOrEqual(4.5);
    // A darken blend keeps the darker value per channel, so sky at or below the ceiling is unchanged.
    expect(atMost(middle, ceiling)).toBe(true);
    expect(atMost(top, label)).toBe(true);
    const ground = properties['--ceiling-ground'] ?? '';
    expect(contrast(WHITE, ground)).toBeGreaterThanOrEqual(4.5);
    for (const slope of [...palette.hills[2], ...palette.hills[3]]) {
      expect(atMost(slope, ground)).toBe(true);
    }
  });

  it('keeps clear daytime skies bright and night skies dark', () => {
    const day = scenePalette('clear', { night: false, heavy: false });
    const night = scenePalette('clear', { night: true, heavy: false });

    expect(luminance(day.sky[1])).toBeGreaterThan(0.2);
    expect(luminance(night.sky[1])).toBeLessThan(0.05);
  });

  it('darkens the sky for heavy rain only', () => {
    const rain = scenePalette('rain', { night: false, heavy: false });
    const heavy = scenePalette('rain', { night: false, heavy: true });

    expect(heavy.sky).not.toEqual(rain.sky);
    expect(heavy.hills).toEqual(rain.hills);
    expect(scenePalette('snow', { night: false, heavy: true })).toEqual(
      scenePalette('snow', { night: false, heavy: false }),
    );
  });

  it('exposes every colour as a custom property', () => {
    const properties = paletteProperties(scenePalette('clear', { night: false, heavy: false }));

    expect(Object.keys(properties)).toEqual(
      expect.arrayContaining([
        '--sky-top',
        '--cloud-body',
        '--cloud-shade',
        '--fog',
        '--ceiling',
        '--ceiling-label',
        '--ceiling-ground',
        '--h1-top',
        '--h4-bottom',
      ]),
    );
    expect(Object.values(properties).every((value) => value.length > 0)).toBe(true);
  });
});
