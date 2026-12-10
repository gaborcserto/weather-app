import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { provideIcons } from '@ng-icons/core';
import { lucideCloudRain, lucideThermometer } from '@ng-icons/lucide';

import { LanguageService } from '../../language.service';
import { PanelStatus } from '../../shared/panel-status/panel-status';
import { SegmentedControl } from '../../shared/segmented-control/segmented-control';
import { ForecastChart } from './chart/chart';
import { ForecastDay, ForecastMeasure } from './forecast.types';

@Component({
  selector: 'app-forecast',
  imports: [PanelStatus, ForecastChart, SegmentedControl],
  providers: [provideIcons({ lucideThermometer, lucideCloudRain })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './forecast.html',
  styleUrl: './forecast.scss',
})
export class Forecast {
  readonly locale = inject(LanguageService);
  readonly state = input<'loading' | 'empty' | 'error'>('empty');
  /** Temperature unit label for the data table, such as "°C". */
  readonly unitSymbol = input('°C');
  readonly forecast = input<readonly ForecastDay[]>([]);
  readonly days = signal(7);
  readonly metric = signal<ForecastMeasure>('temperature');
  readonly metricOptions = computed(() => [
    {
      value: 'temperature' as const,
      label: this.locale.text().temperature,
      icon: 'lucideThermometer',
    },
    {
      value: 'precipitation' as const,
      label: this.locale.text().precipitation,
      icon: 'lucideCloudRain',
    },
  ]);
  readonly dayOptions = computed(() => [
    { value: 7, label: this.locale.text().seven },
    { value: 14, label: this.locale.text().fourteen },
  ]);
  readonly visibleDays = computed(() => this.forecast().slice(0, this.days()));
}
