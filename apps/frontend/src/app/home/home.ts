import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal } from '@angular/core';

import { Clock } from '../core/clock';
import { ErrorMessage } from '../error/error-message';
import { ERROR_STATES } from '../error/error-states';
import { Favorites } from '../favorites/favorites';
import { LanguageService } from '../language.service';
import { localizedLocation, locationLabel } from '../location/location';
import { SelectedLocation } from '../location/selected-location';
import { NewsFeed } from '../news/news';
import { PanelState } from '../shared/panel-status/panel-status';
import { currentWeatherView } from '../weather/current-presentation';
import { CurrentWeatherPanel } from '../weather/current/current';
import { DashboardWeather, DashboardWeatherState } from '../weather/dashboard-weather';
import { DetailsState, WeatherDetails } from '../weather/details/details';
import { Forecast } from '../weather/forecast/forecast';
import { forecastDays } from '../weather/forecast/forecast-presentation';
import { TemperatureUnitPreference } from '../weather/temperature';

/** Dashboard container: maps the selected location's remote data to presentation components. */
@Component({
  selector: 'app-home',
  imports: [CurrentWeatherPanel, WeatherDetails, Forecast, Favorites, NewsFeed, ErrorMessage],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './home.html',
  styleUrl: './home.scss',
})
export class Home {
  readonly locale = inject(LanguageService);
  private readonly data = inject(DashboardWeather);
  private readonly selected = inject(SelectedLocation);
  private readonly clock = inject(Clock);
  private readonly unit = inject(TemperatureUnitPreference).unit;
  readonly unavailableState = ERROR_STATES.unavailable;

  /**
   * Whether the Gateway itself could not be reached, so no section could load either. A failing
   * service behind it keeps the section-level states instead. The message stays through a retry,
   * so it does not flash back to placeholders, and any answer from the Gateway clears it.
   */
  readonly gatewayUnavailable = linkedSignal<DashboardWeatherState, boolean>({
    source: () => this.data.state(),
    computation: (state, previous) => {
      switch (state.status) {
        case 'error':
          return state.failure.gatewayUnreachable;
        case 'loading':
          return previous?.value ?? false;
        default:
          return false;
      }
    },
  });

  /**
   * The location the weather belongs to. Names resolved after the weather request started arrive
   * on the selected location, which keeps the same identity, so it is preferred when it matches.
   */
  readonly location = computed(() => {
    const state = this.data.state();
    const selected = this.selected.location();

    if (state.status === 'idle') {
      return null;
    }

    return selected?.id === state.location.id ? selected : state.location;
  });

  private readonly place = computed(() => {
    const location = this.location();

    return location ? localizedLocation(location, this.locale.language()) : null;
  });

  /** The loaded panel's own heading, so the text does not change when the weather arrives. */
  readonly heading = computed(() => {
    const place = this.place();

    return place ? locationLabel(place) : null;
  });

  readonly weather = computed(() => {
    const state = this.data.state();
    const place = this.place();

    if (state.status !== 'ready' || !place) {
      return null;
    }

    return currentWeatherView(place, state.weather, this.data.calendar(), {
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

  /** Placeholders while loading; a failed load is an error, not data still to come. */
  readonly detailsState = computed<DetailsState>(() => {
    const { status } = this.data.state();

    return status === 'loading' || status === 'error' ? status : 'empty';
  });

  readonly forecastState = computed<'loading' | 'empty' | 'error'>(() => {
    const state = this.data.state();

    if (state.status === 'loading' || state.status === 'error') {
      return state.status;
    }

    return state.status === 'ready' && state.weather.forecast.status === 'unavailable'
      ? 'error'
      : 'empty';
  });

  retry(): void {
    this.data.retry();
  }
}
