import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

import { LanguageService } from '../../language.service';
import { CLOUD_SILHOUETTES, cloudOutline } from '../scene/scene-art';
import { ARC_BOX, arcPoint, SEMICIRCLE_PATH } from './arc-geometry';
import { AIR_QUALITY_GAUGE_BANDS, type GaugeBand, UV_GAUGE_BANDS } from './measurement-scales';
import type { Measurement } from './measurements';
import type { PressurePoint } from './pressure-trend';

const BAND_GAP = 1.5;
const RING_RADIUS = 40;
// The vertical scale spans at least SPARKLINE_MINIMUM_RANGE hPa, so a change of a few tenths stays
// nearly flat.
const SPARKLINE_INSET = 9;
const SPARKLINE_MINIMUM_RANGE = 4;

export interface GaugeSegment {
  readonly offset: number;
  readonly length: number;
  readonly step: GaugeBand['step'];
}

// The arrow points where the wind blows to, opposite the bearing it comes from.
export function windArrowRotation(fromDegrees: number): number {
  return (fromDegrees + 180) % 360;
}

export function gaugeSegments(bands: readonly GaugeBand[]): GaugeSegment[] {
  return bands.map(({ start, end, step }, index) => ({
    offset: start * 100,
    length: Math.max(0, (end - start) * 100 - (index < bands.length - 1 ? BAND_GAP : 0)),
    step,
  }));
}

const DROPLET_PATH = 'M24 4C18 15 6 28 6 41a18 18 0 0 0 36 0C42 28 30 15 24 4Z';
// The outline spans x 6–94 and y 14–64; the template's view box frames it with room for the stroke.
const CLOUD_PATH = cloudOutline(CLOUD_SILHOUETTES.small);

export interface Sparkline {
  readonly line: string;
  readonly area: string;
  readonly end: { readonly x: number; readonly y: number };
}

// An unreported hour widens the step instead of adding an estimated point.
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

// Hidden from assistive technology: the card states every value it draws as text.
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

  readonly pressureLine = computed(() => {
    const measurement = this.measurement();

    return measurement.kind === 'pressure' ? sparkline(measurement.history) : null;
  });

  readonly arcMarker = computed(() => {
    const measurement = this.measurement();

    return 'fraction' in measurement && measurement.fraction !== null
      ? arcPoint(measurement.fraction)
      : null;
  });
}
