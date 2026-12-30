import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

import type { MessageKey } from '../../i18n/messages.en';
import { LanguageService } from '../../language.service';
import { CLOUD_SILHOUETTES, cloudOutline } from '../scene/scene-art';
import { AIR_QUALITY_GAUGE_BANDS, UV_GAUGE_BANDS, UV_GAUGE_MAXIMUM } from './measurement-scales';
import type { Measurement } from './measurements';
import {
  cloudBox,
  cloudFillRect,
  cloudViewBox,
  COMPASS_ARROW_PATH,
  compassTicksPath,
  gaugeSegments,
  type GaugeSegment,
  NEUTRAL_TRACK,
  SCALE_BAR,
  SCALE_BOX,
  SCALE_CENTER_Y,
  scaleMarkerX,
  SPARKLINE_BOX,
  sparkline,
  windArrowRotation,
} from './visual-geometry';

const RING_RADIUS = 40;

// Compass letters sit inside the dial, clear of the cardinal ticks and the arrow's tip.
const CARDINAL_LABELS = [
  { key: 'compassShortN', x: 50, y: 22 },
  { key: 'compassShortE', x: 78, y: 50 },
  { key: 'compassShortS', x: 50, y: 78 },
  { key: 'compassShortW', x: 22, y: 50 },
] as const satisfies readonly {
  readonly key: MessageKey;
  readonly x: number;
  readonly y: number;
}[];

// Shared by the wide scales; the gauge classes live in the stylesheet.
const UV_SEGMENTS = gaugeSegments(UV_GAUGE_BANDS);
const AIR_QUALITY_SEGMENTS = gaugeSegments(AIR_QUALITY_GAUGE_BANDS);
const CARDINAL_TICKS = compassTicksPath();

// Counts scale instances so each clip path has a unique id in the document.
let nextScaleId = 0;
let nextCloudId = 0;

const CLOUD_SILHOUETTE = CLOUD_SILHOUETTES.small;

// Measurements drawn across the card's full width, under their reading.
const LINEAR_KINDS: readonly Measurement['kind'][] = ['humidity', 'pressure', 'uv', 'air-quality'];

// Hidden from assistive technology: the card states every value it draws as text.
@Component({
  selector: 'app-measurement-visual',
  imports: [NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './measurement-visual.html',
  styleUrl: './measurement-visual.scss',
  host: { 'aria-hidden': 'true', '[class.linear]': 'isLinear()' },
})
export class MeasurementVisual {
  readonly locale = inject(LanguageService);
  readonly measurement = input.required<Measurement>();
  readonly cloudPath = cloudOutline(CLOUD_SILHOUETTE);
  readonly cloudBounds = cloudBox(CLOUD_SILHOUETTE);
  readonly cloudFrame = cloudViewBox(this.cloudBounds);
  // Each cloud names its own clip path, so several clouds on the page never share one.
  readonly cloudClipId = `cloud-fill-${(nextCloudId += 1)}`;
  readonly arrowPath = COMPASS_ARROW_PATH;
  readonly ticksPath = CARDINAL_TICKS;
  readonly scaleBox = SCALE_BOX;
  readonly scaleBar = SCALE_BAR;
  readonly scaleCenterY = SCALE_CENTER_Y;
  // Each instance names its own clip path, so several scales on the page never share one.
  readonly barClipId = `scale-bar-${(nextScaleId += 1)}`;
  readonly sparklineBox = SPARKLINE_BOX;
  readonly ringRadius = RING_RADIUS;

  readonly isLinear = computed(() => LINEAR_KINDS.includes(this.measurement().kind));

  // The cloud fills by its measured fraction; without a reading it stays empty.
  readonly cloudFill = computed(() => {
    const measurement = this.measurement();
    const fraction = 'fraction' in measurement ? measurement.fraction : null;

    return cloudFillRect(this.cloudBounds, fraction ?? 0);
  });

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

  readonly compassLabels = computed(() => {
    const text = this.locale.text();

    // Localized names can be two letters (Hungarian "Ny"); those are set smaller to clear the ticks.
    return CARDINAL_LABELS.map(({ key, x, y }) => ({
      x,
      y,
      text: text[key],
      wide: text[key].length > 1,
    }));
  });

  // Null leaves the hub alone: the arrow is drawn only for a stated direction.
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

  // The scale's segments; pressure without history shows a neutral track with its marker.
  readonly segments = computed((): readonly GaugeSegment[] => {
    switch (this.measurement().kind) {
      case 'uv':
        return UV_SEGMENTS;
      case 'air-quality':
        return AIR_QUALITY_SEGMENTS;
      case 'pressure':
        return NEUTRAL_TRACK;
      default:
        return [];
    }
  });

  // The scale's end labels name its lowest and highest categories, or the UV range's maximum.
  readonly scaleEnds = computed((): { readonly start: string; readonly end: string } | null => {
    const text = this.locale.text();

    switch (this.measurement().kind) {
      case 'uv':
        return { start: '0', end: `${UV_GAUGE_MAXIMUM}+` };
      case 'air-quality':
        return { start: text.airQualityGood, end: text.airQualityExtremelyPoor };
      default:
        return null;
    }
  });

  readonly markerX = computed(() => {
    const measurement = this.measurement();

    return 'fraction' in measurement && measurement.fraction !== null
      ? scaleMarkerX(measurement.fraction)
      : null;
  });
}
