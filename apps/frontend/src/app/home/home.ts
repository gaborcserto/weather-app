import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';

import { Clock } from '../core/clock';
import { Favorites } from '../favorites/favorites';
import { LanguageService } from '../language.service';
import { NewsFeed } from '../news/news';
import { PanelState } from '../shared/panel-status/panel-status';
import { currentWeatherView } from '../weather/current-presentation';
import { CurrentWeatherPanel } from '../weather/current/current';
import { DashboardWeather } from '../weather/dashboard-weather';
import { WeatherDetails } from '../weather/details/details';
import { Forecast } from '../weather/forecast/forecast';
import { forecastDays } from '../weather/forecast/forecast-presentation';
import { TemperatureUnitPreference } from '../weather/temperature';

/** Dashboard container: maps the selected location's remote data to presentation components. */
@Component({
  selector: 'app-home',
  imports: [CurrentWeatherPanel, WeatherDetails, Forecast, Favorites, NewsFeed],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './home.html',
  styleUrl: './home.scss',
})
export class Home {
  readonly locale = inject(LanguageService);
  private readonly data = inject(DashboardWeather);
  private readonly clock = inject(Clock);
  private readonly unit = inject(TemperatureUnitPreference).unit;

  readonly location = computed(() => {
    const state = this.data.state();

    return state.status === 'idle' ? null : state.location;
  });

  readonly heading = computed(() => this.location()?.name ?? null);

  readonly weather = computed(() => {
    const state = this.data.state();

    if (state.status !== 'ready') {
      return null;
    }

    return currentWeatherView(state.location, state.weather, this.data.calendar(), {
      now: this.clock.now(),
      unit: this.unit(),
      language: this.locale.language(),
      text: this.locale.text(),
    });
  });

  readonly weatherState = computed<PanelState | 'ready'>(() => {
    const state = this.data.state();

    switch (state.status) {
      case 'idle':
        return 'empty';
      case 'loading':
        return 'loading';
      case 'error':
        return state.failure.kind === 'offline' ? 'offline' : 'error';
      case 'ready':
        if (state.refreshing) {
          return 'refreshing';
        }

        if (state.failure) {
          return state.failure.kind === 'offline' ? 'offline' : 'stale';
        }

        return state.weather.current.status === 'available' ? 'ready' : 'unavailable';
    }
  });

  readonly weatherMessage = computed(() => {
    const text = this.locale.text();
    const state = this.data.state();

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
        return state.status === 'error' && state.failure.kind === 'not-found'
          ? text.weatherNotFound
          : text.weatherError;
      case 'unavailable':
        return text.weatherEmpty;
      default:
        return text.chooseLocationHint;
    }
  });

  readonly forecast = computed(() => {
    const state = this.data.state();

    return state.status === 'ready'
      ? forecastDays(state.weather, this.unit(), this.locale.language(), this.locale.text())
      : [];
  });

  readonly unitSymbol = computed(() => (this.unit() === 'f' ? '°F' : '°C'));

  readonly forecastState = computed<'loading' | 'empty' | 'error'>(() => {
    const state = this.data.state();

    if (state.status === 'loading') {
      return 'loading';
    }

    return state.status === 'ready' && state.weather.forecast.status === 'unavailable'
      ? 'error'
      : 'empty';
  });

  retry(): void {
    this.data.retry();
  }
}
