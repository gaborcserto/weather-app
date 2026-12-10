import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { AIR_QUALITY_GAUGE_BANDS, type GaugeBand, UV_GAUGE_BANDS } from './measurement-scales';
import type { Measurement } from './measurements';

/** Semicircle radius in the 100 × 56 gauge box; the arc is centred at (50, 50). */
const ARC_RADIUS = 40;
/** Gap between neighbouring category segments, in the arc's normalized path length of 100. */
const BAND_GAP = 1.5;

/** A category segment of a banded gauge, in the gauge's normalized path length of 100. */
export interface GaugeSegment {
  readonly offset: number;
  readonly length: number;
  readonly level: GaugeBand['level'];
}

/**
 * Point on a left-to-right semicircle for a share of its length: 0 at the left end, 1 at the right
 * and highest at 0.5. Used for the sun's daylight position and the UV marker.
 */
export function arcPoint(share: number): { readonly x: number; readonly y: number } {
  const angle = Math.PI * Math.min(1, Math.max(0, share));

  return {
    x: 50 - ARC_RADIUS * Math.cos(angle),
    y: 50 - ARC_RADIUS * Math.sin(angle),
  };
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
  return bands.map(({ start, end, level }, index) => ({
    offset: start * 100,
    length: Math.max(0, (end - start) * 100 - (index < bands.length - 1 ? BAND_GAP : 0)),
    level,
  }));
}

/** A rounded droplet in a 48 × 64 box, its point at the top. */
const DROPLET_PATH = 'M24 4C18 15 6 28 6 41a18 18 0 0 0 36 0C42 28 30 15 24 4Z';

const UV_SEGMENTS = gaugeSegments(UV_GAUGE_BANDS);
const AIR_QUALITY_SEGMENTS = gaugeSegments(AIR_QUALITY_GAUGE_BANDS);

/**
 * Compact decorative visualization of one measurement. It is hidden from assistive technology
 * because the card states every value it draws as text.
 */
@Component({
  selector: 'app-measurement-visual',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './measurement-visual.html',
  styleUrl: './measurement-visual.scss',
  host: { 'aria-hidden': 'true' },
})
export class MeasurementVisual {
  readonly measurement = input.required<Measurement>();
  readonly uvSegments = UV_SEGMENTS;
  readonly airQualitySegments = AIR_QUALITY_SEGMENTS;
  readonly dropletPath = DROPLET_PATH;

  /**
   * Position along the gauge as a percentage for fraction-based visuals; for precipitation, the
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

  readonly arrowRotation = computed(() => {
    const measurement = this.measurement();

    return measurement.kind === 'wind' && measurement.directionDegrees !== null
      ? windArrowRotation(measurement.directionDegrees)
      : null;
  });

  /** Marker on the UV semicircle, or the sun on its daylight arc. */
  readonly arcMarker = computed(() => {
    const measurement = this.measurement();

    if (measurement.kind === 'sun') {
      return measurement.daylight === null ? null : arcPoint(measurement.daylight);
    }

    return measurement.kind === 'uv' && measurement.fraction !== null
      ? arcPoint(measurement.fraction)
      : null;
  });

  /** Elapsed share of the sun-path arc, in the arc's normalized path length of 100. */
  readonly sunElapsed = computed(() => {
    const measurement = this.measurement();

    return measurement.kind === 'sun' && measurement.daylight !== null
      ? measurement.daylight * 100
      : 0;
  });
}
