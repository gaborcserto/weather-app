import type { CloudSilhouette } from '../scene/scene-art';
import type { GaugeBand, ScaleStep } from './measurement-scales';
import type { PressurePoint } from './pressure-trend';

// One continuous bar in a 100 × 12 box: the bar fills 2–10 units and the marker is centred on it.
export const SCALE_BOX = { width: 100, height: 12 } as const;
export const SCALE_CENTER_Y = SCALE_BOX.height / 2;
export const SCALE_BAR = { top: 2, height: 8 } as const;

// A category band as a rectangle in scale units; boundaries are shared exactly, with no gaps.
export interface GaugeSegment {
  readonly start: number;
  readonly width: number;
  // Null draws a neutral track.
  readonly step: ScaleStep | null;
}

export const NEUTRAL_TRACK: readonly GaugeSegment[] = [{ start: 0, width: 100, step: null }];

// The arrow points where the wind blows to, opposite the bearing it comes from.
export function windArrowRotation(fromDegrees: number): number {
  return (fromDegrees + 180) % 360;
}

// Each band runs one unit under the next one. The later band paints over that overlap, so every
// visible boundary stays exactly at its threshold, and anti-aliasing cannot show a seam.
export const BAND_OVERLAP = 1;

// Proportional to the bands' thresholds.
export function gaugeSegments(bands: readonly GaugeBand[]): GaugeSegment[] {
  return bands.map(({ start, end, step }) => ({
    start: start * SCALE_BOX.width,
    width: (end - start) * SCALE_BOX.width + BAND_OVERLAP,
    step,
  }));
}

export function scaleMarkerX(fraction: number): number {
  return Math.round(Math.min(1, Math.max(0, fraction)) * 1000) / 10;
}

// Compass in a 100 × 100 box; the dial is centred at (50, 50).
const COMPASS_CENTER = 50;
const COMPASS_RIM = 44;
// Points at 22.5° steps; cardinal points carry the longer ticks.
const TICK_COUNT = 16;
const CARDINAL_TICK_INNER = 38;
const MINOR_TICK_INNER = 42;

// Pointing north at rest; rotated to the wind's downwind bearing.
export const COMPASS_ARROW_PATH = 'M50 34L56 52H53V70H47V52H44Z';

function compassPoint(angle: number, radius: number): string {
  const x = COMPASS_CENTER + radius * Math.sin(angle);
  const y = COMPASS_CENTER - radius * Math.cos(angle);

  return `${Math.round(x * 10) / 10} ${Math.round(y * 10) / 10}`;
}

export function compassTicksPath(): string {
  return Array.from({ length: TICK_COUNT }, (_, index) => {
    const angle = (index * 2 * Math.PI) / TICK_COUNT;
    const inner = index % (TICK_COUNT / 4) === 0 ? CARDINAL_TICK_INNER : MINOR_TICK_INNER;

    return `M${compassPoint(angle, inner)}L${compassPoint(angle, COMPASS_RIM)}`;
  }).join('');
}

// Sparkline in a 100 × 36 box, so the pressure trend spans the card's full width; its height fits the
// square card with the header, reading and note.
export const SPARKLINE_BOX = { width: 100, height: 36 } as const;
const SPARKLINE_INSET_X = 8;
const SPARKLINE_INSET_Y = 8;
// The vertical scale spans at least SPARKLINE_MINIMUM_RANGE hPa, so a change of a few tenths stays
// nearly flat.
const SPARKLINE_MINIMUM_RANGE = 4;

export interface Sparkline {
  readonly line: string;
  readonly area: string;
  readonly end: { readonly x: number; readonly y: number };
}

// The outline's stroke extends this far beyond its geometry, so the viewBox and the fill keep it whole.
export const CLOUD_OUTLINE_MARGIN = 1;

export interface CloudBox {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export interface UserRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The cloud's geometric extent: its lobes' outer edges and its flat base. */
export function cloudBox({ bottom, lobes }: CloudSilhouette): CloudBox {
  return {
    left: Math.min(...lobes.map(([cx, , r]) => cx - r)),
    top: Math.min(...lobes.map(([, cy, r]) => cy - r)),
    right: Math.max(...lobes.map(([cx, , r]) => cx + r)),
    bottom,
  };
}

/** The viewBox that frames the cloud and its outline stroke, in the cloud's user units. */
export function cloudViewBox(box: CloudBox): string {
  const x = box.left - CLOUD_OUTLINE_MARGIN;
  const y = box.top - CLOUD_OUTLINE_MARGIN;
  const width = box.right - box.left + 2 * CLOUD_OUTLINE_MARGIN;
  const height = box.bottom - box.top + 2 * CLOUD_OUTLINE_MARGIN;

  return `${x} ${y} ${width} ${height}`;
}

/**
 * The rectangle that fills the cloud from its base up to `fraction` of its height. The edge is
 * placed by the cloud's own bounds, so 0 leaves it empty and 1 reaches its top. The rectangle
 * reaches past the sides and the base so only the cloud's height limits the fill.
 */
export function cloudFillRect(box: CloudBox, fraction: number): UserRect {
  const level = Math.min(1, Math.max(0, fraction));
  const edge = box.bottom - (box.bottom - box.top) * level;

  return {
    x: box.left - CLOUD_OUTLINE_MARGIN,
    y: edge,
    width: box.right - box.left + 2 * CLOUD_OUTLINE_MARGIN,
    height: box.bottom + CLOUD_OUTLINE_MARGIN - edge,
  };
}

// An unreported hour widens the step instead of adding an estimated point.
export function sparkline(points: readonly PressurePoint[]): Sparkline | null {
  if (points.length < 2) {
    return null;
  }

  const values = points.map(({ pressure }) => pressure);
  const middle = (Math.min(...values) + Math.max(...values)) / 2;
  const range = Math.max(SPARKLINE_MINIMUM_RANGE, Math.max(...values) - Math.min(...values));
  const width = SPARKLINE_BOX.width - 2 * SPARKLINE_INSET_X;
  const height = SPARKLINE_BOX.height - 2 * SPARKLINE_INSET_Y;
  const round = (value: number): number => Math.round(value * 10) / 10;
  const coordinates = points.map(({ share, pressure }) => ({
    x: round(SPARKLINE_INSET_X + share * width),
    y: round(SPARKLINE_INSET_Y + (0.5 - (pressure - middle) / range) * height),
  }));
  const line = coordinates.map(({ x, y }, index) => `${index ? 'L' : 'M'}${x} ${y}`).join('');
  const first = coordinates[0];
  const end = coordinates.at(-1);

  if (!first || !end) {
    return null;
  }

  const floor = SPARKLINE_BOX.height - SPARKLINE_INSET_Y;

  return { line, area: `${line}L${end.x} ${floor}L${first.x} ${floor}Z`, end };
}
