import { describe, expect, it } from 'vitest';

import {
  AIR_QUALITY_GAUGE_BANDS,
  airQualityCategory,
  compassPoint,
  scaleFraction,
  UV_GAUGE_BANDS,
  UV_GAUGE_MAXIMUM,
  uvCategory,
} from './measurement-scales';

describe('uvCategory', () => {
  it.each([
    [0, 'uvLow', 1],
    [2.4, 'uvLow', 1],
    [2.5, 'uvModerate', 3],
    [5, 'uvModerate', 3],
    [6, 'uvHigh', 4],
    [7.4, 'uvHigh', 4],
    [8, 'uvVeryHigh', 5],
    [10.4, 'uvVeryHigh', 5],
    [10.5, 'uvExtreme', 6],
    [14, 'uvExtreme', 6],
  ] as const)('classifies index %s as %s on the rounded WHO scale', (index, label, level) => {
    expect(uvCategory(index)).toEqual({ label, level });
  });
});

describe('airQualityCategory', () => {
  it.each([
    [0, 'airQualityGood', 1],
    [20, 'airQualityGood', 1],
    [20.1, 'airQualityFair', 2],
    [40, 'airQualityFair', 2],
    [60, 'airQualityModerate', 3],
    [80, 'airQualityPoor', 4],
    [100, 'airQualityVeryPoor', 5],
    [100.1, 'airQualityExtremelyPoor', 6],
    [480, 'airQualityExtremelyPoor', 6],
  ] as const)('places European AQI %s in the %s band', (index, label, level) => {
    expect(airQualityCategory(index)).toEqual({ label, level });
  });
});

describe('scaleFraction', () => {
  it('positions values linearly and clamps values outside the scale', () => {
    expect(scaleFraction(1010, 970, 1050)).toBe(0.5);
    expect(scaleFraction(940, 970, 1050)).toBe(0);
    expect(scaleFraction(1080, 970, 1050)).toBe(1);
  });
});

describe('compassPoint', () => {
  it.each([
    [0, 'N'],
    [22, 'N'],
    [23, 'NE'],
    [90, 'E'],
    [225, 'SW'],
    [337, 'NW'],
    [338, 'N'],
    [360, 'N'],
    [-90, 'W'],
  ] as const)('names the sector the wind blows from at %s°', (degrees, point) => {
    expect(compassPoint(degrees)).toBe(point);
  });
});

describe('gauge bands', () => {
  it('places UV boundaries where the rounded index changes category', () => {
    const ends = UV_GAUGE_BANDS.map(({ end }) => end * UV_GAUGE_MAXIMUM);

    expect(ends).toHaveLength(5);

    [2.5, 5.5, 7.5, 10.5, 11].forEach((expected, index) =>
      expect(ends[index]).toBeCloseTo(expected),
    );
    expect(UV_GAUGE_BANDS[0]?.start).toBe(0);
  });

  it('spans good to very poor air quality on the 0–100 gauge', () => {
    expect(AIR_QUALITY_GAUGE_BANDS.map(({ level }) => level)).toEqual([1, 2, 3, 4, 5]);
    expect(AIR_QUALITY_GAUGE_BANDS.at(-1)?.end).toBe(1);
  });
});
