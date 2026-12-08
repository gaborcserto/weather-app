import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCloudSun } from '@ng-icons/lucide';

import { CurrentWeather, FavoriteLocation, NewsArticle } from './dashboard.types';
import { LanguageService } from './language.service';
import { PanelState, PanelStatus } from './panel-status';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-home',
  imports: [NgIcon, PanelStatus],
  providers: [provideIcons({ lucideCloudSun })],
  templateUrl: './home.html',
  styleUrl: './home.scss',
})
export class Home {
  readonly locale = inject(LanguageService);
  readonly weatherState = input<PanelState | 'ready'>('unavailable');
  readonly forecastState = input<'empty' | 'error'>('empty');
  readonly weather = input<CurrentWeather | null>(null);
  readonly favorites = input<readonly FavoriteLocation[]>([]);
  readonly articles = input<readonly NewsArticle[]>([]);
  readonly newsEnabled = input(false);
  readonly newsView = input<'compact' | 'images'>('compact');
  readonly days = signal(7);
  readonly metric = signal<'temperature' | 'precipitation'>('temperature');

  statusState(): PanelState {
    const state = this.weatherState();

    return state === 'ready' ? 'empty' : state;
  }

  weatherMessage(): string {
    const text = this.locale.text();

    switch (this.weatherState()) {
      case 'loading':
        return text.loading;
      case 'refreshing':
        return text.refreshing;
      case 'stale':
        return text.stale;
      case 'offline':
        return text.offline;
      case 'error':
        return text.weatherError;
      case 'empty':
      case 'ready':
        return text.weatherEmpty;
      default:
        return text.unavailable;
    }
  }

  setDays(event: Event): void {
    this.days.set((event.target as HTMLSelectElement).value === '14' ? 14 : 7);
  }

  setMetric(event: Event): void {
    this.metric.set(
      (event.target as HTMLSelectElement).value === 'precipitation'
        ? 'precipitation'
        : 'temperature',
    );
  }
}
