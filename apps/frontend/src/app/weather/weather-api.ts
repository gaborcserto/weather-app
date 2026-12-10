import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import type {
  CurrentWeatherSummary,
  WeatherBatchItem,
  WeatherLocationRequest,
  WeatherResponse,
} from '@weather-news/contracts';

import { WEATHER_BATCH_LIMIT } from '../core/contract-constants';
import { Decoder, InvalidResponseError } from '../core/http/decode';
import { Gateway } from '../core/http/gateway';
import {
  decodeCurrentWeatherSummary,
  decodeWeatherBatch,
  decodeWeatherResponse,
} from './weather-decoders';

/** Location fields the Gateway needs to identify a place; units are always metric. */
export type WeatherLocation = Omit<WeatherLocationRequest, 'unitSystem'>;

@Injectable({ providedIn: 'root' })
export class WeatherApi {
  private readonly gateway = inject(Gateway);

  /** Current conditions and up to 14 forecast days; each section may be unavailable on its own. */
  forecast(location: WeatherLocation): Observable<WeatherResponse> {
    return this.gateway.get('/v1/weather', locationParams(location), decodeWeatherResponse);
  }

  current(location: WeatherLocation): Observable<CurrentWeatherSummary> {
    return this.gateway.get(
      '/v1/weather/current',
      locationParams(location),
      decodeCurrentWeatherSummary,
    );
  }

  /** Results correspond positionally to the requested locations (at most ten per request). */
  currentBatch(locations: readonly WeatherLocation[]): Observable<readonly WeatherBatchItem[]> {
    if (locations.length === 0 || locations.length > WEATHER_BATCH_LIMIT) {
      throw new RangeError(`Batch size must be between 1 and ${WEATHER_BATCH_LIMIT}`);
    }

    const body = { locations: locations.map(requestLocation), unitSystem: 'metric' };

    const decode: Decoder<readonly WeatherBatchItem[]> = (value, path) => {
      const { results } = decodeWeatherBatch(value, path);

      if (results.length !== locations.length) {
        throw new InvalidResponseError(`${path}.results`);
      }

      return results;
    };

    return this.gateway.post('/v1/weather/current/batch', body, decode);
  }
}

function requestLocation(location: WeatherLocation): WeatherLocation {
  const { latitude, longitude, name, country, countryCode } = location;

  return { latitude, longitude, name, country, countryCode };
}

function locationParams(location: WeatherLocation): Record<string, string | number> {
  return { ...requestLocation(location), unitSystem: 'metric' };
}
