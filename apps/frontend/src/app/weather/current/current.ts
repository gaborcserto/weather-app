import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';

import { CurrentWeather } from '../../dashboard.types';
import { FavoriteToggle } from '../../favorites/favorite-toggle';
import { LanguageService } from '../../language.service';
import { SavedLocation } from '../../location/location';
import { PlaceAttribution } from '../../location/place-attribution';
import { PanelState, PanelStatus } from '../../shared/panel-status/panel-status';
import { WeatherSceneLayers } from '../scene/weather-scene';
import { weatherIconPath } from '../weather-icon';

/**
 * The current-weather panel: location and local time, the reading beside its icon, and calendar
 * information, all in light type over the illustrated scene, whose palettes keep it legible.
 */
@Component({
  selector: 'app-current-weather',
  imports: [FavoriteToggle, PanelStatus, PlaceAttribution, WeatherSceneLayers],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './current.html',
  styleUrl: './current.scss',
})
export class CurrentWeatherPanel {
  readonly locale = inject(LanguageService);
  readonly weather = input<CurrentWeather | null>(null);
  readonly state = input<PanelState | 'ready'>('unavailable');
  readonly message = input('');
  /** The place and country label while its weather is loading or failed. */
  readonly heading = input<string | null>(null);
  /** The shown location, which the favorite control saves; null before a location is chosen. */
  readonly location = input<SavedLocation | null>(null);
  readonly retry = output();
  readonly iconPath = weatherIconPath;

  statusState(): PanelState {
    const state = this.state();

    return state === 'ready' ? 'empty' : state;
  }
}
