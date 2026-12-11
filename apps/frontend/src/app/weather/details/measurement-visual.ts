import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

import { LanguageService } from '../../language.service';
import { CLOUD_SILHOUETTES, cloudOutline } from '../scene/scene-art';
import { ARC_BOX, arcPoint, SEMICIRCLE_PATH } from './arc-geometry';
import { AIR_QUALITY_GAUGE_BANDS, type GaugeBand, UV_GAUGE_BANDS } from './measurement-scales';
import type { Measurement } from './measurements';
import type { PressurePoint } from './pressure-trend';

/** Gap between neighbouring category segments, in the arc's normalized path length of 100. */
const BAND_GAP = 1.5;
/** Radius of the precipitation ring in its 100 × 100 box. */
const RING_RADIUS = 40;
/**
 * The sparkline shares the gauges' 100 × 58 box. Its line keeps clear of the edges by the marker's
 * size, and its vertical scale spans at least this many hPa, so a change of a few tenths stays a
 * nearly flat line instead of filling the box.
 */
const SPARKLINE_INSET = 9;
const SPARKLINE_MINIMUM_RANGE = 4;

/** A category segment of a banded gauge, in the gauge's normalized path length of 100. */
export interface GaugeSegment {
  readonly offset: number;
  readonly length: number;
  readonly step: GaugeBand['step'];
}

/**
 * Compass rotation for a meteorological wind direction. The arrow points where the wind blows to,
 * the opposite of the bearing it comes from.
 */
export function windArrowRotation(fromDegrees: number): number {
  return (fromDegrees + 180) % 360;
}

/** Category bands as dash segments with a small gap between them. */
export function gaugeSegments(bands: readonly GaugeBand[]): GaugeSegment[] {
  return bands.map(({ start, end, step }, index) => ({
    offset: start * 100,
    length: Math.max(0, (end - start) * 100 - (index < bands.length - 1 ? BAND_GAP : 0)),
    step,
  }));
}

/** A rounded droplet in a 48 × 64 box, its point at the top. */
const DROPLET_PATH = 'M24 4C18 15 6 28 6 41a18 18 0 0 0 36 0C42 28 30 15 24 4Z';
/**
 * The scene's small three-lobed cloud. Its outline spans x 6–94 and y 14–64 of the silhouette's
 * coordinates, so the template's view box frames it with room for the outline stroke.
 */
const CLOUD_PATH = cloudOutline(CLOUD_SILHOUETTES.small);

/** A sparkline's line, the area under it and its latest point, in the 100 × 58 gauge box. */
export interface Sparkline {
  readonly line: string;
  readonly area: string;
  readonly end: { readonly x: number; readonly y: number };
}

/**
 * Straight segments between the recent values, placed by their actual times: an unreported hour
 * widens the step instead of adding an estimated point. Needs at least two values.
 */
export function sparkline(points: readonly PressurePoint[]): Sparkline | null {
  if (points.length < 2) {
    return null;
  }

  const values = points.map(({ pressure }) => pressure);
  const middle = (Math.min(...values) + Math.max(...values)) / 2;
  const range = Math.max(SPARKLINE_MINIMUM_RANGE, Math.max(...values) - Math.min(...values));
  const [width, height] = [
    ARC_BOX.width - 2 * SPARKLINE_INSET,
    ARC_BOX.height - 2 * SPARKLINE_INSET,
  ];
  const round = (value: number): number => Math.round(value * 10) / 10;
  const coordinates = points.map(({ share, pressure }) => ({
    x: round(SPARKLINE_INSET + share * width),
    y: round(SPARKLINE_INSET + (0.5 - (pressure - middle) / range) * height),
  }));
  const line = coordinates.map(({ x, y }, index) => `${index ? 'L' : 'M'}${x} ${y}`).join('');
  const first = coordinates[0];
  const end = coordinates.at(-1);

  if (!first || !end) {
    return null;
  }

  const floor = ARC_BOX.height - SPARKLINE_INSET;

  return { line, area: `${line}L${end.x} ${floor}L${first.x} ${floor}Z`, end };
}

const UV_SEGMENTS = gaugeSegments(UV_GAUGE_BANDS);
const AIR_QUALITY_SEGMENTS = gaugeSegments(AIR_QUALITY_GAUGE_BANDS);

/**
 * Compact decorative visualization of one standard measurement card, drawn in one fixed box so
 * values and visuals line up across cards. It is hidden from assistive technology because the
 * card states every value it draws as text.
 */
@Component({
  selector: 'app-measurement-visual',
  imports: [NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './measurement-visual.html',
  styleUrl: './measurement-visual.scss',
  host: { 'aria-hidden': 'true' },
})
export class MeasurementVisual {
  readonly locale = inject(LanguageService);
  readonly measurement = input.required<Measurement>();
  readonly dropletPath = DROPLET_PATH;
  readonly cloudPath = CLOUD_PATH;
  readonly arcPath = SEMICIRCLE_PATH;
  readonly ringRadius = RING_RADIUS;

  /**
   * Position along the visual as a percentage for fraction-based visuals; for precipitation, the
   * highest hourly chance today.
   */
  readonly percent = computed(() => {
    const measurement = this.measurement();
    const fraction =
      measurement.kind === 'precipitation'
        ? measurement.chance
        : 'fraction' in measurement
          ? measurement.fraction
          : null;

    return fraction === null ? null : Math.round(fraction * 1000) / 10;
  });

  /** Category segments of the banded gauge for UV and air quality; none for other cards. */
  readonly segments = computed(() => {
    switch (this.measurement().kind) {
      case 'uv':
        return UV_SEGMENTS;
      case 'air-quality':
        return AIR_QUALITY_SEGMENTS;
      default:
        return [];
    }
  });

  readonly arrowRotation = computed(() => {
    const measurement = this.measurement();

    return measurement.kind === 'wind' && measurement.directionDegrees !== null
      ? windArrowRotation(measurement.directionDegrees)
      : null;
  });

  /** Recent pressure as a sparkline; null when fewer than two current values are reported. */
  readonly pressureLine = computed(() => {
    const measurement = this.measurement();

    return measurement.kind === 'pressure' ? sparkline(measurement.history) : null;
  });

  /** The marker on a semicircular gauge: UV, air quality and the pressure fallback share it. */
  readonly arcMarker = computed(() => {
    const measurement = this.measurement();

    return 'fraction' in measurement && measurement.fraction !== null
      ? arcPoint(measurement.fraction)
      : null;
  });
}
