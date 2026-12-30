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
import { MEASUREMENT_KINDS, type Measurement } from './measurements';
import { SunPath } from './sun-path';

export type DetailsState = 'loading' | 'error' | 'empty';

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
  readonly state = input<DetailsState>('empty');
  readonly placeholderKinds = MEASUREMENT_KINDS;

  // Precipitation keeps its forecast even when the current amount is unavailable.
  showsFooter(item: Measurement): boolean {
    if (item.kind === 'precipitation') {
      return item.notes.length > 0 || item.chance !== null;
    }

    return item.value !== null && (item.kind === 'wind' || item.notes.length > 0);
  }

  hasFooterVisual(item: Measurement): boolean {
    return item.kind === 'precipitation';
  }
}
