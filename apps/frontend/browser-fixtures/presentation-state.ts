import { inject } from '@angular/core';

import type {
  CurrentWeatherSummary,
  WeatherBatchItem,
  NewsArticle,
  NewsArticleImage,
  NewsResponse,
  NewsSource,
  NewsSourceOutcome,
  WeatherCondition,
} from '@weather-news/contracts';

import { FavoritesStore } from '../src/app/favorites/favorites-store';
import { LanguageService } from '../src/app/language.service';
import { locationId, SavedLocation } from '../src/app/location/location';
import { SelectedLocation } from '../src/app/location/selected-location';
import { NewsSources } from '../src/app/news/news-sources';
import { ThemeService } from '../src/app/theme.service';
import { TemperatureUnitPreference } from '../src/app/weather/temperature';

// Isolated presentation fixtures. Weather values, publishers and headlines are invented examples
// for visual review and never reach the production entry.

interface FixtureCity {
  readonly name: string;
  readonly country: string;
  readonly countryCode: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly timezone: string;
  readonly areas: readonly string[];
  readonly weather: readonly [number | null, WeatherCondition, boolean] | 'unavailable';
}

const CITIES: readonly FixtureCity[] = [
  {
    name: 'London',
    country: 'United Kingdom',
    countryCode: 'GB',
    latitude: 51.5085,
    longitude: -0.1257,
    timezone: 'Europe/London',
    areas: ['England'],
    weather: [8, 'overcast', true],
  },
  {
    name: 'Paris',
    country: 'France',
    countryCode: 'FR',
    latitude: 48.8534,
    longitude: 2.3488,
    timezone: 'Europe/Paris',
    areas: ['Île-de-France'],
    weather: [10, 'partly-cloudy', true],
  },
  {
    name: 'New York',
    country: 'United States',
    countryCode: 'US',
    latitude: 40.7143,
    longitude: -74.006,
    timezone: 'America/New_York',
    areas: ['New York'],
    weather: [-3, 'clear', false],
  },
  {
    name: 'Szentendre',
    country: 'Hungary',
    countryCode: 'HU',
    latitude: 47.6694,
    longitude: 19.0756,
    timezone: 'Europe/Budapest',
    areas: ['Pest'],
    weather: 'unavailable',
  },
];

const SOURCES: readonly NewsSource[] = [
  {
    id: 'example-daily',
    name: 'Example Daily',
    language: 'hu',
    category: 'Közélet',
    region: 'domestic',
  },
  {
    id: 'example-hirado',
    name: 'Példa Híradó',
    language: 'hu',
    category: null,
    region: 'domestic',
  },
  {
    id: 'example-business',
    name: 'Example Business Weekly Online',
    language: 'hu',
    category: 'Gazdaság',
    region: 'domestic',
  },
  {
    id: 'example-europe',
    name: 'Example Europe',
    language: 'en',
    category: 'News',
    region: 'european',
  },
  {
    id: 'example-continental',
    name: 'Example Continental Review',
    language: 'en',
    category: null,
    region: 'european',
  },
  {
    id: 'example-world',
    name: 'Example World Service',
    language: 'en',
    category: 'World',
    region: 'global',
  },
  { id: 'example-globe', name: 'Example Globe', language: 'en', category: null, region: 'global' },
];

const HEADLINES = [
  'A new chapter for urban green spaces',
  'Communities prepare for the winter season',
  'Local initiatives bring neighbours together',
  'Example headline with a considerably longer title that wraps across several lines in narrow layouts',
  'Researchers publish a fixture study for visual review',
  'Városi kertek: példa főcím a vizuális ellenőrzéshez',
];

function exampleCity(
  name: string,
  index: number,
  weather: FixtureCity['weather'],
  timezone = 'Europe/Budapest',
): FixtureCity {
  return {
    name,
    country: 'Example Country',
    countryCode: 'XX',
    latitude: 10 + index,
    longitude: 10 + index,
    timezone,
    areas: ['Example Region'],
    weather,
  };
}

/**
 * "favorites=conditions": one invented favorite per card background family (day and night) and a
 * long name, for reviewing every favorite card tint.
 */
const CONDITION_CITIES: readonly FixtureCity[] = [
  exampleCity('Example Clear', 0, [21, 'clear', true]),
  exampleCity('Example Partly', 1, [17, 'partly-cloudy', true]),
  exampleCity('Example Overcast', 2, [9, 'overcast', true]),
  exampleCity('Example Fog', 3, [4, 'fog', true]),
  exampleCity('Example Rain', 4, [7, 'rain', true]),
  exampleCity('Example Snow', 5, [-4, 'snow', true]),
  exampleCity('Example Storm', 6, [19, 'thunderstorm', true]),
  exampleCity('Example Clear Night', 7, [3, 'clear', false], 'Asia/Tokyo'),
  exampleCity('Example Partly Night', 8, [5, 'partly-cloudy', false], 'Asia/Tokyo'),
  exampleCity('Example Rain Night', 9, [6, 'rain', false], 'Asia/Tokyo'),
  exampleCity('Example Snow Night', 10, [-8, 'snow', false], 'Asia/Tokyo'),
  exampleCity('Example Considerably Longer Settlement Name For Wrapping', 11, [12, 'fog', false]),
];

/**
 * "favorites=conditions" seeds every condition city; a count such as "favorites=3" seeds that many
 * of them, for reviewing the dashboard layout per number of cards; any other value seeds CITIES.
 */
function favoriteCities(params: URLSearchParams): readonly FixtureCity[] {
  const value = params.get('favorites') ?? '';
  const count = /^\d+$/.test(value) ? Number(value) : null;

  if (count !== null) {
    return CONDITION_CITIES.slice(0, count);
  }

  return value === 'conditions' ? CONDITION_CITIES : CITIES;
}

function savedLocation(city: FixtureCity): SavedLocation {
  return {
    id: locationId(city.countryCode, city.latitude, city.longitude),
    name: city.name,
    country: city.country,
    countryCode: city.countryCode,
    latitude: city.latitude,
    longitude: city.longitude,
    timezone: city.timezone,
    administrativeAreas: city.areas,
  };
}

function batchItem(city: FixtureCity, location: SavedLocation): WeatherBatchItem {
  if (city.weather === 'unavailable') {
    return { status: 'unavailable', reason: 'PROVIDER_UNAVAILABLE' };
  }

  const [temperature, condition, isDay] = city.weather;
  const now = new Date().toISOString();
  const summary: CurrentWeatherSummary = {
    unitSystem: 'metric',
    units: {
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
    },
    location: { ...location, timezone: city.timezone },
    temperature,
    weather: { condition, isDay, intensity: null },
    observedAt: now,
    freshness: { retrievedAt: now, staleAt: now, isStale: false },
  };

  return { status: 'available', data: summary };
}

/** Answers a batch request for fixture favorites by coordinates; other locations are unavailable. */
export function fixtureBatch(requested: readonly { latitude: number; longitude: number }[]): {
  results: WeatherBatchItem[];
} {
  return {
    results: requested.map((location) => {
      const city = [...CITIES, ...CONDITION_CITIES].find(
        (candidate) =>
          candidate.latitude === location.latitude && candidate.longitude === location.longitude,
      );

      return city
        ? batchItem(city, savedLocation(city))
        : { status: 'unavailable', reason: 'PROVIDER_UNAVAILABLE' };
    }),
  };
}

function seedFavorites(params: URLSearchParams): void {
  const store = inject(FavoritesStore);

  for (const city of favoriteCities(params)) {
    const location = savedLocation(city);

    store.add(location);
  }
}

/** The fixture source registry, served by the Gateway stand-in. */
export function fixtureNewsCatalog(): { sources: NewsSource[] } {
  return { sources: [...SOURCES] };
}

/**
 * Fixture article images: "mixed" gives most articles a local image, leaves some text-only and
 * points one at a missing file; "none" omits every image; "broken" points every image at a
 * missing file.
 */
export type NewsImageMode = 'mixed' | 'none' | 'broken';

export function newsImageMode(value: string | null): NewsImageMode {
  return value === 'none' || value === 'broken' ? value : 'mixed';
}

/** Local stand-ins for publisher images, served only by the fixtures build. */
function fixtureImage(mode: NewsImageMode, index: number): NewsArticleImage | undefined {
  const origin = globalThis.location.origin;
  const missing = { url: `${origin}/fixture-images/missing.svg`, width: 1600, height: 900 };

  if (mode === 'none' || (mode === 'mixed' && index % 5 === 3)) {
    return undefined;
  }

  if (mode === 'broken' || index === 1) {
    return missing;
  }

  return { url: `${origin}/fixture-images/news-${(index % 4) + 1}.svg`, width: 1600, height: 900 };
}

/**
 * Example headlines for the requested sources. "news=partial" reports the second requested source
 * as unavailable; every value is invented for visual review.
 */
export function fixtureNews(
  ids: readonly string[],
  { partial, images }: { readonly partial: boolean; readonly images: NewsImageMode },
): NewsResponse {
  const requested = SOURCES.filter((source) => ids.includes(source.id));
  const failed = partial ? requested[1]?.id : undefined;
  const available = requested.filter((source) => source.id !== failed);
  const articles: NewsArticle[] = HEADLINES.flatMap((title, index) =>
    available.slice(index % 2, (index % 2) + 3).map((source, offset) => {
      const image = fixtureImage(images, index * 3 + offset);

      return {
        id: `${source.id}-${index}-${offset}`,
        sourceId: source.id,
        title,
        url: `https://example.com/${source.id}/${index}`,
        publishedAt:
          offset === 2
            ? null
            : new Date(Date.UTC(2026, 11, 8, 9 + index, offset * 7)).toISOString(),
        ...(image ? { image } : {}),
      };
    }),
  );

  return {
    articles,
    sources: requested.map((source) =>
      source.id === failed
        ? ({
            sourceId: source.id,
            status: 'unavailable',
            reason: 'timeout',
          } satisfies NewsSourceOutcome)
        : ({
            sourceId: source.id,
            status: 'available',
            freshness: {
              retrievedAt: '2026-12-08T12:00:00Z',
              staleAt: '2026-12-08T12:00:00Z',
              isStale: false,
            },
          } satisfies NewsSourceOutcome),
    ),
  };
}

/** "news=1" follows one source; any other value follows every fixture source. */
function seedNews(params: URLSearchParams): void {
  const enabled = params.get('news') === '1' ? SOURCES.slice(0, 1) : SOURCES;

  inject(NewsSources).restoreEnabled(enabled.map((source) => source.id));
}

/** "weather=empty" keeps the production empty state; "stress" uses a long location name. */
function seedLocation(params: URLSearchParams): void {
  if (params.get('weather') === 'empty') {
    return;
  }

  const name = params.has('stress') ? 'Hosszú nevű példa település / Example location' : 'Budapest';

  inject(SelectedLocation).select({
    id: locationId('HU', 47.4979, 19.0402),
    name,
    country: 'Hungary',
    countryCode: 'HU',
    latitude: 47.4979,
    longitude: 19.0402,
    timezone: 'Europe/Budapest',
    administrativeAreas: [name],
  });
}

/** Fixtures keep nothing in storage, so "lang", "theme" and "unit" select display preferences. */
function seedPreferences(params: URLSearchParams): void {
  const language = params.get('lang');
  const theme = params.get('theme');

  if (language === 'en' || language === 'hu') {
    inject(LanguageService).setLanguage(language);
  }

  if (theme === 'light' || theme === 'dark') {
    inject(ThemeService).setPreference(theme);
  }

  if (params.get('unit') === 'f') {
    inject(TemperatureUnitPreference).unit.set('f');
  }
}

export function seedPresentationState(): void {
  const params = new URLSearchParams(location.search);

  seedPreferences(params);

  seedLocation(params);

  if (params.has('favorites')) {
    seedFavorites(params);
  }

  if (params.has('news')) {
    seedNews(params);
  }
}
