import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideCloud,
  lucideCloudRain,
  lucideDroplets,
  lucideGauge,
  lucideLeaf,
  lucideSun,
  lucideSunrise,
  lucideWind,
} from '@ng-icons/lucide';

import { CurrentWeather } from '../../dashboard.types';
import { LanguageService } from '../../language.service';
import { PanelStatus } from '../../shared/panel-status/panel-status';
import { MeasurementVisual } from './measurement-visual';
import { MEASUREMENT_KINDS } from './measurements';
import { SunPath } from './sun-path';

/** Why there is no weather to show: still loading, failed, or no location chosen. */
export type DetailsState = 'loading' | 'error' | 'empty';

/** Measurement grid beside the hero; its section heading is visually hidden. */
@Component({
  selector: 'app-weather-details',
  imports: [PanelStatus, NgIcon, MeasurementVisual, SunPath],
  providers: [
    provideIcons({
      lucideCloud,
      lucideCloudRain,
      lucideDroplets,
      lucideGauge,
      lucideLeaf,
      lucideSun,
      lucideSunrise,
      lucideWind,
    }),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './details.html',
  styleUrl: './details.scss',
})
export class WeatherDetails {
  readonly locale = inject(LanguageService);
  readonly weather = input<CurrentWeather | null>(null);
  /** Shown only without weather; loading keeps the grid's layout with placeholder cards. */
  readonly state = input<DetailsState>('empty');
  readonly placeholderKinds = MEASUREMENT_KINDS;
}
