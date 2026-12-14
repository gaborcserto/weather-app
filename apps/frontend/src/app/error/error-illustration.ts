import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideWifiOff } from '@ng-icons/lucide';

import { weatherIconPath } from '../weather/weather-icon';
import type { ErrorArt } from './error-states';

// Decorative: the page states the meaning in text.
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
