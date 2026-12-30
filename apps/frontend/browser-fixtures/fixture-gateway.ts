import { HttpErrorResponse, HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { NEVER, mergeMap, of, throwError, timer } from 'rxjs';

import type {
  DailyCalendarResponse,
  AirQuality,
  DailyForecast,
  DataFreshness,
  PrecedingSolarDay,
  GeocodingLocation,
  PrecipitationIntensity,
  WeatherCondition,
  WeatherResponse,
  WeatherSection,
} from '@weather-news/contracts';

import { SelectedLocation } from '../src/app/location/selected-location';
import { fixtureBatch, fixtureNews, fixtureNewsCatalog, newsImageMode } from './presentation-state';

// Gateway stand-in for browser fixtures; all values are invented for visual review.

const UNITS: WeatherResponse['units'] = {
  temperature: 'celsius',
  windSpeed: 'kilometers-per-hour',
  precipitation: 'millimeters',
  pressure: 'hectopascals',
  visibility: 'kilometers',
  percentage: 'percent',
  windDirection: 'degrees',
  uvIndex: 'uv-index',
  airQualityIndex: 'european-aqi',
  concentration: 'micrograms-per-cubic-meter',
};

const DAYS: readonly (readonly [number, number, number, WeatherCondition])[] = [
  [6, 14, 0, 'partly-cloudy'],
  [5, 12, 1.2, 'overcast'],
  [7, 15, 0, 'clear'],
  [5, 13, 2.4, 'rain'],
  [8, 16, 0, 'clear'],
  [6, 14, 0.6, 'drizzle'],
  [8, 16, 0, 'partly-cloudy'],
  [7, 14, 2, 'rain-showers'],
  [6, 13, 3.1, 'rain'],
  [5, 11, 4, 'thunderstorm'],
  [-1, 4, 1, 'snow'],
  [0, 6, 0, 'fog'],
  [2, 8, 1, 'freezing-drizzle'],
  [3, 9, 0, 'overcast'],
];

function isoDate(offsetDays: number): string {
  return new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

function numberParam(params: URLSearchParams, name: string, fallback: number): number {
  const value = Number(params.get(name) ?? Number.NaN);

  return Number.isFinite(value) ? value : fallback;
}

/** "chance" and "total" set today's forecast probability and amount. */
function forecast(params: URLSearchParams): DailyForecast[] {
  return DAYS.map(([minimum, maximum, dayTotal, condition], index) => {
    const date = isoDate(index);
    const precipitation = index === 0 ? numberParam(params, 'total', dayTotal) : dayTotal;
    const chance = precipitation > 0 ? 60 : 5;

    return {
      date,
      aggregationStart: `${date}T00:00:00.000Z`,
      aggregationEnd: `${isoDate(index + 1)}T00:00:00.000Z`,
      minimumTemperature: minimum,
      maximumTemperature: maximum,
      precipitation,
      maximumHourlyPrecipitationProbabilityPercent:
        index === 0 ? numberParam(params, 'chance', chance) : chance,
      weather: { condition, isDay: null, intensity: gradedIntensity(condition, null) },
      sunrise: `${date}T06:20:00.000Z`,
      sunset: `${date}T14:54:00.000Z`,
      maximumUvIndex: 2,
    };
  });
}

/** The local day before the forecast; "preceding=missing" omits it to show the unavailable arc. */
function precedingSolar(
  params: URLSearchParams,
  freshness: DataFreshness,
): WeatherSection<PrecedingSolarDay> {
  if (params.get('preceding') === 'missing') {
    return { status: 'unavailable', reason: 'NO_DATA' };
  }

  const date = isoDate(-1);

  return {
    status: 'available',
    freshness,
    data: { date, sunrise: `${date}T06:20:00.000Z`, sunset: `${date}T14:54:00.000Z` },
  };
}

/** "condition=rain" etc. selects the observed condition for scene review. */
function fixtureCondition(params: URLSearchParams): WeatherCondition {
  const requested = params.get('condition');

  return DAYS.find(([, , , condition]) => condition === requested)?.[3] ?? 'partly-cloudy';
}

const GRADED: ReadonlySet<WeatherCondition> = new Set([
  'drizzle',
  'freezing-drizzle',
  'rain',
  'freezing-rain',
  'rain-showers',
  'snow',
  'snow-showers',
]);
const INTENSITIES: readonly PrecipitationIntensity[] = ['light', 'moderate', 'heavy'];

/** "intensity=heavy" grades precipitation; ungraded conditions such as storms report none. */
function gradedIntensity(
  condition: WeatherCondition,
  requested: string | null,
): PrecipitationIntensity | null {
  if (!GRADED.has(condition)) {
    return null;
  }

  return INTENSITIES.find((intensity) => intensity === requested) ?? 'moderate';
}

/** "air=unavailable" or "air=poor" selects the air quality section. */
function airQuality(params: URLSearchParams, observedAt: string): WeatherResponse['airQuality'] {
  const requested = params.get('air');

  if (requested === 'unavailable' || params.get('weather') === 'sparse') {
    return { status: 'unavailable', reason: 'PROVIDER_UNAVAILABLE' };
  }

  const poor = requested === 'poor';
  const data: AirQuality = {
    europeanAqi: poor ? 72 : 34,
    pm2_5: poor ? 41.6 : 9.4,
    pm10: poor ? 63 : 17.2,
    nitrogenDioxide: 21,
    ozone: 48,
    observedAt,
  };

  return { status: 'available', freshness: freshnessAt(observedAt), data };
}

const HOUR_MS = 3_600_000;
const PRESSURE_OFFSETS: Readonly<Record<string, readonly (number | null)[]>> = {
  stable: [0.6, 0.4, 0.5, 0.3, 0.1, 0.2, 0],
  rising: [-3.4, -2.9, -2.2, -1.8, -1.1, -0.6, 0],
  falling: [4.1, 3.6, 3, 2.4, 1.7, 0.9, 0],
  // The value three hours before the latest is missing: a sparkline without a trend.
  gap: [0.6, 0.4, 0.5, null, 0.1, 0.2, 0],
  none: [],
};

/**
 * "pressure=stable|rising|falling|gap|none|outdated" selects the recent hourly history, ending at the
 * last full hour; "outdated" ends two hours earlier.
 */
function pressureHistory(params: URLSearchParams, pressure: number, now: number) {
  const requested = params.get('pressure') ?? 'stable';
  const offsets = PRESSURE_OFFSETS[requested] ?? PRESSURE_OFFSETS['stable'] ?? [];
  const last = Math.floor(now / HOUR_MS) * HOUR_MS - (requested === 'outdated' ? 2 * HOUR_MS : 0);

  return offsets.flatMap((offset, index) =>
    offset === null
      ? []
      : [
          {
            time: new Date(last - (offsets.length - 1 - index) * HOUR_MS).toISOString(),
            pressure: Math.round((pressure + offset) * 10) / 10,
          },
        ],
  );
}

function freshnessAt(now: string) {
  return { retrievedAt: now, staleAt: now, isStale: false };
}

function weather(params: URLSearchParams, location: WeatherResponse['location']): WeatherResponse {
  const time = Date.now();
  const now = new Date(time).toISOString();
  const freshness = freshnessAt(now);
  const pressure = numberParam(params, 'hpa', 1024);
  const partial = params.get('weather') === 'partial';
  // "weather=sparse" keeps the current section but drops optional measurements.
  const sparse = params.get('weather') === 'sparse';
  const condition = fixtureCondition(params);
  const strongWind = params.get('wind') === 'strong';

  return {
    unitSystem: 'metric',
    units: UNITS,
    location,
    current: partial
      ? { status: 'unavailable', reason: 'PROVIDER_TIMEOUT' }
      : {
          status: 'available',
          freshness,
          data: {
            temperature: 12.3,
            apparentTemperature: 10.1,
            relativeHumidityPercent: 65,
            dewPoint: sparse ? null : 5.8,
            pressure,
            pressureHistory: sparse ? [] : pressureHistory(params, pressure, time),
            windSpeed: strongWind ? 46 : 12,
            windDirectionDegrees: sparse ? null : 250,
            windGust: sparse ? null : strongWind ? 72 : 25,
            // "clouds" and "rain" set the cloud cover and the last 15 minutes' amount.
            cloudCoverPercent: numberParam(params, 'clouds', 40),
            precipitation: numberParam(params, 'rain', 0),
            precipitationIntervalSeconds: 900,
            visibility: sparse ? null : 10,
            uvIndex: sparse || params.has('night') ? null : 1.8,
            weather: {
              condition,
              isDay: !params.has('night'),
              intensity: gradedIntensity(condition, params.get('intensity')),
            },
            observedAt: now,
          },
        },
    forecast: { status: 'available', freshness, data: forecast(params) },
    precedingDay: precedingSolar(params, freshness),
    airQuality: airQuality(params, now),
  };
}

const CALENDAR_FIXTURES: Readonly<
  Record<string, { readonly names: readonly string[]; readonly holidays: readonly string[] }>
> = {
  none: { names: [], holidays: [] },
  nameday: { names: ['Mária'], holidays: [] },
  holiday: { names: [], holidays: ['Example Remembrance Day'] },
  both: { names: ['Mária', 'Judit'], holidays: ['Example Remembrance Day'] },
  many: {
    names: ['Mária', 'Judit', 'Hajnalka', 'Bernadett', 'Example Name With Several Parts'],
    holidays: [
      'Example Remembrance Day',
      'A considerably longer example public holiday name that wraps across lines',
    ],
  },
};

/** "calendar=none|nameday|holiday|both|many" selects name days and holidays. */
function calendar(
  params: URLSearchParams,
  date: string,
  countryCode: string,
): DailyCalendarResponse {
  const fixture =
    CALENDAR_FIXTURES[params.get('calendar') ?? 'nameday'] ?? CALENDAR_FIXTURES['nameday'];

  return {
    date,
    countryCode,
    namedays: { status: 'available', primary: [...fixture.names], secondary: [] },
    holidays: {
      status: 'available',
      holidays: fixture.holidays.map((name) => ({ localName: name, englishName: name })),
      freshness: { retrievedAt: date, staleAt: date, isStale: false },
    },
  };
}

const PLACE_NAMES: readonly (readonly [string, readonly string[]])[] = [
  ['Budapest', ['Budapest']],
  ['Budaörs', ['Pest']],
  ['Budakeszi', ['Pest']],
  ['Budakalász', ['Pest']],
  ['Budafok-Tétény Example District', ['Budapest', 'Central Hungary Example Statistical Region']],
  ['Budajenő', ['Pest']],
  ['Budatava Lakeside Example Settlement With A Very Long Name', ['Veszprém']],
  ['Budapest Example Northern Suburb', ['Pest', 'Szentendre Example District']],
  ['Budaliget', ['Budapest']],
  ['Budavári Example Village', ['Bács-Kiskun']],
];
const PLACES: readonly GeocodingLocation[] = PLACE_NAMES.map(([name, areas], index) => ({
  name,
  administrativeAreas: [...areas],
  country: 'Hungary',
  countryCode: 'HU',
  latitude: 47.5 + index / 100,
  longitude: 19 + index / 100,
  timezone: 'Europe/Budapest',
}));

/** "reverse=error" fails the lookup; otherwise the requested coordinates are named after the first example place. */
function reverseGeocoding(state: string | null, latitude: number, longitude: number) {
  const place = PLACES[0];

  if (!place || state === 'error') {
    return throwError(
      () => new HttpErrorResponse({ status: 503, url: '/api/v1/geocoding/reverse' }),
    );
  }

  return of(
    new HttpResponse({
      status: 200,
      body: {
        location: { ...place, latitude, longitude },
        freshness: freshnessAt(new Date().toISOString()),
      },
    }),
  );
}

/** "geo=loading|empty|error" selects the search state; otherwise matches start with the query. */
function geocoding(state: string | null, query: string) {
  if (state === 'loading') {
    return NEVER;
  }

  if (state === 'error') {
    return throwError(
      () => new HttpErrorResponse({ status: 503, url: '/api/v1/geocoding/search' }),
    );
  }

  const prefix = query.toLocaleLowerCase('hu');
  const locations =
    state === 'empty'
      ? []
      : PLACES.filter((place) => place.name.toLocaleLowerCase('hu').startsWith(prefix.slice(0, 3)));
  const now = new Date().toISOString();

  return of(new HttpResponse({ status: 200, body: { locations, freshness: freshnessAt(now) } }));
}

function requestedLocations(body: unknown): { latitude: number; longitude: number }[] {
  const locations = typeof body === 'object' && body && 'locations' in body ? body.locations : null;

  return Array.isArray(locations)
    ? locations.flatMap((item: unknown) =>
        typeof item === 'object' &&
        item &&
        'latitude' in item &&
        'longitude' in item &&
        typeof item.latitude === 'number' &&
        typeof item.longitude === 'number'
          ? [{ latitude: item.latitude, longitude: item.longitude }]
          : [],
      )
    : [];
}

export const fixtureGateway: HttpInterceptorFn = (request) => {
  const params = new URLSearchParams(location.search);
  const selected = inject(SelectedLocation).location();
  const path = request.url;

  if (path === '/api/v1/weather' && selected) {
    switch (params.get('weather')) {
      case 'loading':
        return NEVER;
      case 'error':
        return throwError(
          () =>
            new HttpErrorResponse({
              status: 503,
              url: path,
              error: {
                statusCode: 503,
                code: 'SERVICE_UNAVAILABLE',
                message: '',
                requestId: 'fixture',
                retryable: true,
              },
            }),
        );
    }

    const zone = selected.timezone ?? 'Europe/Budapest';

    return of(
      new HttpResponse({ status: 200, body: weather(params, { ...selected, timezone: zone }) }),
    );
  }

  if (path === '/api/v1/weather/current/batch') {
    // "favorites=error" fails the whole batch request.
    if (params.get('favorites') === 'error') {
      return throwError(() => new HttpErrorResponse({ status: 503, url: path }));
    }

    return of(
      new HttpResponse({ status: 200, body: fixtureBatch(requestedLocations(request.body)) }),
    );
  }

  if (path === '/api/v1/news/sources') {
    return params.get('news') === 'catalog-error'
      ? timer(2000).pipe(
          mergeMap(() => throwError(() => new HttpErrorResponse({ status: 503, url: path }))),
        )
      : of(new HttpResponse({ status: 200, body: fixtureNewsCatalog() }));
  }

  if (path === '/api/v1/news/articles') {
    if (params.get('news') === 'error') {
      return throwError(() => new HttpErrorResponse({ status: 503, url: path }));
    }

    const ids = (request.params.get('sources') ?? '').split(',');

    return of(
      new HttpResponse({
        status: 200,
        body: fixtureNews(ids, {
          partial: params.get('news') === 'partial',
          images: newsImageMode(params.get('newsImages')),
        }),
      }),
    );
  }

  if (path === '/api/v1/geocoding/search') {
    return geocoding(params.get('geo'), request.params.get('query') ?? '');
  }

  if (path === '/api/v1/geocoding/reverse') {
    return reverseGeocoding(
      params.get('reverse'),
      Number(request.params.get('latitude')),
      Number(request.params.get('longitude')),
    );
  }

  if (path === '/api/v1/calendar/day') {
    const date = request.params.get('date') ?? isoDate(0);

    return of(
      new HttpResponse({
        status: 200,
        body: calendar(params, date, request.params.get('countryCode') ?? 'HU'),
      }),
    );
  }

  return throwError(() => new HttpErrorResponse({ status: 404, url: path }));
};
