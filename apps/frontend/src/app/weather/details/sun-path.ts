import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { weatherIconPath } from '../weather-icon';
import { ARC_BOX, arcPoint, SEMICIRCLE_PATH } from './arc-geometry';
import type { SolarView } from './measurements';

const UNPLACED = { x: 50, y: 34 } as const;

// The icon's position is temporal progress, not the altitude or phase of the sun or moon.
@Component({
  selector: 'app-sun-path',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './sun-path.html',
  styleUrl: './sun-path.scss',
})
export class SunPath {
  readonly solar = input.required<SolarView>();
  readonly arcPath = SEMICIRCLE_PATH;

  readonly icon = computed(() =>
    weatherIconPath(this.solar().phase === 'day' ? 'clear-day' : 'clear-night'),
  );

  readonly elapsed = computed(() => {
    const { polar, phase, progress } = this.solar();

    if (polar) {
      return phase === 'day' ? 100 : 0;
    }

    return progress === null ? 0 : progress * 100;
  });

  readonly position = computed(() => {
    const { progress } = this.solar();
    const point = progress === null ? UNPLACED : arcPoint(progress);

    return { left: (point.x / ARC_BOX.width) * 100, top: (point.y / ARC_BOX.height) * 100 };
  });
}
