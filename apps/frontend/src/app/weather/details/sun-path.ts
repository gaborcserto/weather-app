import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { weatherIconPath } from '../weather-icon';
import { ARC_BOX, arcPoint, SEMICIRCLE_PATH } from './arc-geometry';
import type { SolarView } from './measurements';

/** Where the icon rests when the period's progress is unknown or polar: inside the arc, not on it. */
const UNPLACED = { x: 50, y: 34 } as const;

/**
 * The double-width sunrise and sunset visualization. Day and night share one upper arc: the
 * Meteocons sun or moon sits at the elapsed share of the current period, a solid stroke marks the
 * elapsed part and a dashed one the rest. The position is temporal progress, not the altitude or
 * phase of the sun or moon.
 */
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

  /** Elapsed stroke in the arc's normalized length of 100: all of it on a polar day. */
  readonly elapsed = computed(() => {
    const { polar, phase, progress } = this.solar();

    if (polar) {
      return phase === 'day' ? 100 : 0;
    }

    return progress === null ? 0 : progress * 100;
  });

  /** The icon's centre as percentages of the arc box, so it follows the drawn arc at any size. */
  readonly position = computed(() => {
    const { progress } = this.solar();
    const point = progress === null ? UNPLACED : arcPoint(progress);

    return { left: (point.x / ARC_BOX.width) * 100, top: (point.y / ARC_BOX.height) * 100 };
  });
}
