import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { weatherIconPath } from '../weather-icon';
import { SUN_ARC_BOX, SUN_ARC_PATH, sunArcElapsedPath, sunArcPoint } from './arc-geometry';
import type { SolarView } from './measurements';

// The icon's position is temporal progress, not the altitude or phase of the sun or moon.
// Without a known progress there is no position on the arc, so the icon is omitted.
@Component({
  selector: 'app-sun-path',
  imports: [NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './sun-path.html',
  styleUrl: './sun-path.scss',
})
export class SunPath {
  readonly solar = input.required<SolarView>();
  readonly arcPath = SUN_ARC_PATH;

  readonly icon = computed(() =>
    weatherIconPath(this.solar().phase === 'day' ? 'clear-day' : 'clear-night'),
  );

  // The elapsed stroke ends at the marker. Polar daylight is the whole arc; polar night and unknown
  // progress have none.
  readonly elapsedPath = computed(() => {
    const { polar, phase, progress } = this.solar();

    if (polar) {
      return phase === 'day' ? sunArcElapsedPath(1) : null;
    }

    return progress === null || progress <= 0 ? null : sunArcElapsedPath(progress);
  });

  readonly position = computed(() => {
    const { progress } = this.solar();

    if (progress === null) {
      return null;
    }

    const point = sunArcPoint(progress);

    return {
      left: (point.x / SUN_ARC_BOX.width) * 100,
      top: (point.y / SUN_ARC_BOX.height) * 100,
    };
  });
}
