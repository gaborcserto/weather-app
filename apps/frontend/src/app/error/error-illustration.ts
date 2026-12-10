import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideWifiOff } from '@ng-icons/lucide';

import { weatherIconPath } from '../weather/weather-icon';
import type { ErrorArt } from './error-states';

/**
 * The decorative central artwork of an error page: a bundled Meteocons icon with an optional face
 * overlay in the icon's own 128-unit coordinates, or a Lucide symbol. The page states the meaning
 * in text, so the artwork is hidden from assistive technologies.
 */
@Component({
  selector: 'app-error-illustration',
  imports: [NgIcon],
  providers: [provideIcons({ lucideWifiOff })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './error-illustration.html',
  styleUrl: './error-illustration.scss',
  host: { 'aria-hidden': 'true' },
})
export class ErrorIllustration {
  readonly art = input.required<ErrorArt>();
  readonly iconPath = weatherIconPath;
}
