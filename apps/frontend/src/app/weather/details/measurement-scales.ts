import type { MessageKey } from '../../i18n/messages.en';

/** Ordered risk level, 1 (lowest) to 6, shared by the UV and air quality colour tokens. */
export type RiskLevel = 1 | 2 | 3 | 4 | 5 | 6;

export interface ScaleCategory {
  readonly level: RiskLevel;
  readonly label: MessageKey;
}

interface Band extends ScaleCategory {
  /** Inclusive upper bound of the band. */
  readonly upTo: number;
}

/**
 * WHO Global Solar UV Index exposure categories, applied to the index rounded to a whole number
 * as the WHO publishes it: 0–2 low, 3–5 moderate, 6–7 high, 8–10 very high, 11+ extreme.
 */
const UV_BANDS: readonly Band[] = [
  { upTo: 2, level: 1, label: 'uvLow' },
  { upTo: 5, level: 3, label: 'uvModerate' },
  { upTo: 7, level: 4, label: 'uvHigh' },
  { upTo: 10, level: 5, label: 'uvVeryHigh' },
  { upTo: Infinity, level: 6, label: 'uvExtreme' },
];

/**
 * European Air Quality Index bands as documented by the EEA and the provider: 0–20 good, 20–40
 * fair, 40–60 moderate, 60–80 poor, 80–100 very poor, above 100 extremely poor. A value on a shared
 * boundary belongs to the lower band.
 */
const AIR_QUALITY_BANDS: readonly Band[] = [
  { upTo: 20, level: 1, label: 'airQualityGood' },
  { upTo: 40, level: 2, label: 'airQualityFair' },
  { upTo: 60, level: 3, label: 'airQualityModerate' },
  { upTo: 80, level: 4, label: 'airQualityPoor' },
  { upTo: 100, level: 5, label: 'airQualityVeryPoor' },
  { upTo: Infinity, level: 6, label: 'airQualityExtremelyPoor' },
];

/** The gauge spans these ranges; larger values fill it completely. */
export const UV_GAUGE_MAXIMUM = 11;
export const AIR_QUALITY_GAUGE_MAXIMUM = 100;
/** Typical sea-level pressure range used only to position the marker, not to classify it. */
export const PRESSURE_SCALE = { low: 970, high: 1050 } as const;

/** One category's span on a gauge, as fractions of the gauge length. */
export interface GaugeBand {
  readonly start: number;
  readonly end: number;
  readonly level: RiskLevel;
}

/**
 * Category spans along a gauge of the given maximum. `edgeOffset` moves each boundary to where the
 * category actually changes: UV categories apply to the rounded index, so "low" ends at 2.5.
 */
function gaugeBands(bands: readonly Band[], maximum: number, edgeOffset: number): GaugeBand[] {
  let start = 0;

  return bands.flatMap(({ upTo, level }) => {
    if (start >= 1) {
      return [];
    }

    const end = Math.min(1, (upTo + edgeOffset) / maximum);
    const band = { start, end, level };

    start = end;

    return [band];
  });
}

export const UV_GAUGE_BANDS = gaugeBands(UV_BANDS, UV_GAUGE_MAXIMUM, 0.5);
export const AIR_QUALITY_GAUGE_BANDS = gaugeBands(AIR_QUALITY_BANDS, AIR_QUALITY_GAUGE_MAXIMUM, 0);

function category(bands: readonly Band[], value: number): ScaleCategory {
  const band = bands.find(({ upTo }) => value <= upTo) ?? bands[bands.length - 1];

  return { level: band.level, label: band.label };
}

export function uvCategory(index: number): ScaleCategory {
  return category(UV_BANDS, Math.round(index));
}

export function airQualityCategory(index: number): ScaleCategory {
  return category(AIR_QUALITY_BANDS, index);
}

/** Position of a value on a linear scale as a fraction clamped to 0–1. */
export function scaleFraction(value: number, minimum: number, maximum: number): number {
  return Math.min(1, Math.max(0, (value - minimum) / (maximum - minimum)));
}

const COMPASS_POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

export type CompassPoint = (typeof COMPASS_POINTS)[number];

/**
 * Eight-point compass sector for a meteorological wind direction: the bearing the wind blows from,
 * measured clockwise from north.
 */
export function compassPoint(degrees: number): CompassPoint {
  const normalized = ((degrees % 360) + 360) % 360;

  return COMPASS_POINTS[Math.round(normalized / 45) % COMPASS_POINTS.length];
}
