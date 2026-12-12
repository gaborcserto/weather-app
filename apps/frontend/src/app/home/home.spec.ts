import { ApplicationRef, signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { DailyCalendarResponse, NewsSource, WeatherResponse } from '@weather-news/contracts';

import { ApiFailure } from '../core/http/api-failure';
import { FavoritesStore } from '../favorites/favorites-store';
import { LanguageService } from '../language.service';
import { SavedLocation } from '../location/location';
import { SelectedLocation } from '../location/selected-location';
import { NewsApi } from '../news/news-api';
import { NewsSources } from '../news/news-sources';
import { DashboardWeather, DashboardWeatherState } from '../weather/dashboard-weather';
import { MEASUREMENT_KINDS } from '../weather/details/measurements';
import { TemperatureUnitPreference } from '../weather/temperature';
import { WeatherApi } from '../weather/weather-api';
import { Home } from './home';

// Dashboard tests exercise forecast content, while jsdom cannot render Chart.js canvases.
vi.mock('chart.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('chart.js')>()),
  Chart: class {
    static register(): void {}
    destroy(): void {}
    draw(): void {}
  },
}));

const exampleLocation: SavedLocation = {
  id: 'XX:1.0000:2.0000',
  name: 'Example city',
  country: 'Example country',
  countryCode: 'XX',
  latitude: 1,
  longitude: 2,
  timezone: 'UTC',
  administrativeAreas: [],
};

const freshness = {
  retrievedAt: '2026-12-09T10:00:00Z',
  staleAt: '2026-12-09T10:15:00Z',
  isStale: false,
};
const exampleSource: NewsSource = {
  id: 'example',
  name: 'Example source',
  language: 'en',
  category: null,
  region: 'global',
};
/** Fixed clock: the dashboard derives the location's local date from the current time. */
const NOW = new Date('2026-12-09T12:00:00Z');
const DAY_MS = 86_400_000;
const today = '2026-12-09';

function response(overrides: Partial<WeatherResponse> = {}): WeatherResponse {
  return {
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
    location: { ...exampleLocation, timezone: 'UTC' },
    current: {
      status: 'available',
      freshness,
      data: {
        temperature: 18.4,
        apparentTemperature: 16,
        relativeHumidityPercent: 65,
        dewPoint: null,
        pressure: 1012,
        pressureHistory: [],
        windSpeed: 9,
        windDirectionDegrees: null,
        windGust: null,
        cloudCoverPercent: null,
        precipitation: null,
        precipitationIntervalSeconds: null,
        uvIndex: null,
        visibility: null,
        weather: { condition: 'clear', isDay: true, intensity: null },
        observedAt: freshness.retrievedAt,
      },
    },
    airQuality: { status: 'unavailable', reason: 'NO_DATA' },
    forecast: {
      status: 'available',
      freshness,
      data: Array.from({ length: 14 }, (_, index) => ({
        date: new Date(NOW.getTime() + index * DAY_MS).toISOString().slice(0, 10),
        aggregationStart: freshness.retrievedAt,
        aggregationEnd: freshness.staleAt,
        minimumTemperature: 4,
        maximumTemperature: 12,
        precipitation: 3,
        maximumHourlyPrecipitationProbabilityPercent: 50,
        weather: { condition: 'rain' as const, isDay: null, intensity: null },
        sunrise: null,
        sunset: null,
        maximumUvIndex: null,
      })),
    },
    ...overrides,
  };
}

const calendar: DailyCalendarResponse = {
  date: today,
  countryCode: 'XX',
  namedays: { status: 'available', primary: ['Example'], secondary: [] },
  holidays: {
    status: 'available',
    holidays: [{ localName: 'Helyi ünnep', englishName: 'Holiday' }],
    freshness,
  },
};

interface Stub {
  state: WritableSignal<DashboardWeatherState>;
  calendar: WritableSignal<DailyCalendarResponse | null>;
  retry: ReturnType<typeof vi.fn>;
}

let stub: Stub;

function ready(
  weather = response(),
  extra: { refreshing?: boolean; failure?: ApiFailure | null } = {},
): DashboardWeatherState {
  return {
    status: 'ready',
    location: exampleLocation,
    weather,
    refreshing: extra.refreshing ?? false,
    failure: extra.failure ?? null,
  };
}

async function render(state: DashboardWeatherState): Promise<HTMLElement> {
  stub.state.set(state);
  const fixture = TestBed.createComponent(Home);
  await fixture.whenStable();

  return fixture.nativeElement as HTMLElement;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  stub = {
    state: signal<DashboardWeatherState>({ status: 'idle' }),
    calendar: signal(null),
    retry: vi.fn(),
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: DashboardWeather, useValue: stub },
      // Optional sections load through their own owners; keep them off the network.
      {
        provide: NewsApi,
        useValue: {
          sources: () => of({ sources: [exampleSource] }),
          // The dashboard shows only headlines with an image.
          articles: () =>
            of({
              articles: [
                {
                  id: 'example-1',
                  sourceId: exampleSource.id,
                  title: 'Example headline',
                  url: 'https://example.com/news/1',
                  publishedAt: null,
                  image: { url: 'https://img.example.com/1.jpg', width: 1600, height: 900 },
                },
              ],
              sources: [],
            }),
        },
      },
      { provide: WeatherApi, useValue: { currentBatch: () => of([]) } },
    ],
  });
});

afterEach(() => {
  vi.useRealTimers();
  delete document.documentElement.dataset['theme'];
});

it('prompts for a location before one is selected', async () => {
  const element = await render({ status: 'idle' });

  expect(element.querySelector('h1')?.textContent).toContain('Choose a location');
  expect(element.textContent).toContain('Search for a city to see its current weather.');
});

it('maps observed night weather to the night scene independently of the application theme', async () => {
  document.documentElement.dataset['theme'] = 'light';
  const night = response();
  const element = await render(
    ready({
      ...night,
      current:
        night.current.status === 'available'
          ? {
              ...night.current,
              data: {
                ...night.current.data,
                weather: { condition: 'partly-cloudy', isDay: false, intensity: null },
              },
            }
          : night.current,
    }),
  );

  expect(element.querySelector('app-weather-scene')?.className).toContain('night');
  expect(element.querySelector('.weather-icon')?.getAttribute('src')).toContain(
    'partly-cloudy-night.svg',
  );
});

it('displays measurements, local time and calendar information without inventing values', async () => {
  stub.calendar.set(calendar);
  const element = await render(ready());
  const text = element.textContent ?? '';

  expect(element.querySelector('h1')?.textContent).toContain('Example city, Example country');
  expect(element.querySelector('.time')?.textContent).toBe('12:00');
  expect(text).toContain('18°');
  expect(text).toContain('Clear');
  expect(text).toContain('65%');
  expect(text).toContain('1,012 hPa');
  expect(text).toContain('High: 12°');
  expect(text).toContain('Low: 4°');
  expect(text).toContain('Example');
  expect(text).toContain('Holiday');
  expect(element.querySelector('.card[data-kind="visibility"]')).toBeNull();
  const cloudCover = element.querySelector('.card[data-kind="cloud-cover"]');
  expect(cloudCover?.classList).toContain('unavailable');
  expect(cloudCover?.textContent).toContain('Not available');
  expect(cloudCover?.querySelector('.value')).toBeNull();
});

it('converts only temperatures when Fahrenheit is selected', async () => {
  TestBed.inject(TemperatureUnitPreference).unit.set('f');
  const element = await render(ready());

  expect(element.querySelector('.temperature')?.textContent).toContain('65°');
  expect(element.textContent).toContain('9 km/h');
});

it('keeps cached weather visible while showing a stale warning', async () => {
  const element = await render(ready(response(), { failure: new ApiFailure('unavailable', true) }));

  expect(element.textContent).toContain('Example city');
  expect(element.textContent).toContain('previously saved weather');
});

it('keeps the loaded layout with silent placeholders while loading', async () => {
  const element = await render({ status: 'loading', location: exampleLocation });
  const cards = [...element.querySelectorAll('app-weather-details .grid.loading .card')];

  expect(element.querySelector('h1')?.textContent?.trim()).toBe('Example city, Example country');
  expect(element.querySelector('.hero [role="status"]')?.textContent).toContain('Loading weather');
  expect(
    element.querySelectorAll('.hero [aria-hidden="true"] .placeholder').length,
  ).toBeGreaterThan(5);
  expect(cards.map((card) => card.getAttribute('data-kind'))).toEqual(MEASUREMENT_KINDS);
  expect(element.querySelector('.grid.loading')?.getAttribute('aria-hidden')).toBe('true');
  expect(element.querySelector('.forecast .loading')?.getAttribute('aria-hidden')).toBe('true');
  expect(element.textContent).not.toContain('will appear');
});

it('reports failed sections instead of data still to come', async () => {
  const element = await render({
    status: 'error',
    location: exampleLocation,
    failure: new ApiFailure('server', true),
  });

  expect(element.querySelector('.details')?.textContent).toContain(
    'The measurements could not be updated.',
  );
  expect(element.querySelector('.forecast')?.textContent).toContain(
    'The forecast could not be updated.',
  );
  expect(element.textContent).not.toContain('will appear');
});

describe('unreachable Gateway', () => {
  const unreachable: DashboardWeatherState = {
    status: 'error',
    location: exampleLocation,
    failure: new ApiFailure('unavailable', true, null, true),
  };

  it('replaces the sections with the 503 explanation and retries in place', async () => {
    const element = await render(unreachable);
    const message = element.querySelector('[role="alert"] app-error-message');
    const retry = message?.querySelector<HTMLButtonElement>('button');

    expect(element.querySelector('.dashboard')).toBeNull();
    expect(element.querySelectorAll('h1')).toHaveLength(1);
    expect(message?.querySelector('h1')?.textContent).toContain(
      'Error code 503 – Weather is taking a short break',
    );
    expect(message?.textContent).toContain('The service is temporarily unavailable.');
    expect(message?.querySelector('a')).toBeNull();
    expect(element.textContent).not.toContain('will appear');

    retry?.click();
    expect(stub.retry).toHaveBeenCalledTimes(1);
  });

  it('keeps the explanation through a retry and restores the dashboard on recovery', async () => {
    const element = await render(unreachable);
    stub.state.set({ status: 'loading', location: exampleLocation });
    await TestBed.inject(ApplicationRef).whenStable();

    expect(element.querySelector('app-error-message')).not.toBeNull();
    expect(element.querySelector<HTMLButtonElement>('app-error-message button')?.disabled).toBe(
      true,
    );

    stub.state.set(ready());
    await TestBed.inject(ApplicationRef).whenStable();

    expect(element.querySelector('app-error-message')).toBeNull();
    expect(element.querySelector('.hero.has-weather')).not.toBeNull();
  });

  it('leaves a failing service behind a reachable Gateway to the section states', async () => {
    const element = await render({
      status: 'error',
      location: exampleLocation,
      failure: new ApiFailure('unavailable', true, 'request-1'),
    });

    expect(element.querySelector('app-error-message')).toBeNull();
    expect(element.querySelector('.hero')?.textContent).toContain('Weather could not be updated');
  });

  it('keeps valid weather when a refresh cannot reach the Gateway', async () => {
    const element = await render(ready(response(), { failure: unreachable.failure }));

    expect(element.querySelector('app-error-message')).toBeNull();
    expect(element.textContent).toContain('previously saved weather');
  });
});

it.each([
  [ready(response(), { refreshing: true }), 'Refreshing weather'],
  [ready(response(), { failure: new ApiFailure('offline', true) }), 'You are offline'],
])('shows a status while retaining available weather', async (state, message) => {
  const element = await render(state);

  expect(element.textContent).toContain(message);
  expect(element.querySelector('.hero.has-weather')).not.toBeNull();
});

it('offers a retry when the first load fails', async () => {
  const element = await render({
    status: 'error',
    location: exampleLocation,
    failure: new ApiFailure('server', true),
  });

  expect(element.textContent).toContain('Weather could not be updated');
  element.querySelector<HTMLButtonElement>('.hero .retry')?.click();
  expect(stub.retry).toHaveBeenCalledTimes(1);
});

it('explains a location without weather data', async () => {
  const element = await render({
    status: 'error',
    location: exampleLocation,
    failure: new ApiFailure('not-found', false),
  });

  expect(element.textContent).toContain('No weather data is available for this location.');
});

it('shows an empty current section while the forecast stays available', async () => {
  const element = await render(
    ready(response({ current: { status: 'unavailable', reason: 'NO_DATA' } })),
  );

  expect(element.querySelector('.hero')?.textContent).toContain('No current weather is available.');
  expect(element.textContent).toContain('High: 12°');
});

it('isolates a forecast failure from current weather', async () => {
  const element = await render(
    ready(response({ forecast: { status: 'unavailable', reason: 'PROVIDER_TIMEOUT' } })),
  );

  expect(element.querySelector('.hero')?.textContent).toContain('Example city');
  expect(element.querySelector('.forecast [role="alert"]')?.textContent).toContain(
    'The forecast could not be updated.',
  );
});

it('changes forecast duration without changing the selected measurement', async () => {
  const element = await render(ready());
  const label = (text: string): HTMLLabelElement | undefined =>
    [...element.querySelectorAll('label')].find((item) => item.textContent?.includes(text));
  const precipitation = label('Precipitation');
  const fourteen = label('14 days');

  precipitation?.querySelector('input')?.click();
  fourteen?.querySelector('input')?.click();
  await TestBed.inject(ApplicationRef).whenStable();

  expect(element.textContent).toContain('3 mm');
  expect(precipitation?.querySelector('input')?.checked).toBe(true);
  expect(fourteen?.querySelector('input')?.checked).toBe(true);
});

describe('dashboard optional sections', () => {
  // The scrollable news source selector reveals its selection; jsdom has no element scrolling.
  beforeEach(() => {
    Object.defineProperty(HTMLElement.prototype, 'scrollTo', {
      configurable: true,
      value: vi.fn(),
    });
  });

  afterEach(() => {
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
  });

  it.each([
    { favorites: false, news: false },
    { favorites: true, news: false },
    { favorites: false, news: true },
    { favorites: true, news: true },
  ])('shows only selected or enabled sections: $favorites / $news', async ({ favorites, news }) => {
    const sources = TestBed.inject(NewsSources);

    if (favorites) {
      TestBed.inject(FavoritesStore).add(exampleLocation);
    }

    if (news) {
      sources.restoreEnabled(['example']);
    }

    const fixture = TestBed.createComponent(Home);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(!!element.querySelector('#favorites-heading')).toBe(favorites);
    expect(!!element.querySelector('#news-heading')).toBe(news);
  });

  it('shows at most four image headlines in the dashboard News section', async () => {
    const headlines = Array.from({ length: 6 }, (_, index) => ({
      id: `example-${index}`,
      sourceId: exampleSource.id,
      title: `Example headline ${index}`,
      url: `https://example.com/news/${index}`,
      publishedAt: null,
      image: { url: `https://img.example.com/${index}.jpg`, width: 1600, height: 900 },
    }));
    TestBed.overrideProvider(NewsApi, {
      useValue: {
        sources: () => of({ sources: [exampleSource] }),
        articles: () => of({ articles: headlines, sources: [] }),
      },
    });
    TestBed.inject(NewsSources).restoreEnabled(['example']);
    const fixture = TestBed.createComponent(Home);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('#news-heading')).not.toBeNull();
    expect(element.querySelectorAll('ul.grid.uniform > li img')).toHaveLength(4);
  });

  it('shows saved favorites on the dashboard', async () => {
    const store = TestBed.inject(FavoritesStore);
    store.add(exampleLocation);
    const fixture = TestBed.createComponent(Home);
    await fixture.whenStable();

    expect(
      (fixture.nativeElement as HTMLElement).querySelector('#favorites-heading'),
    ).not.toBeNull();
    expect(store.entries()).toHaveLength(1);
  });
});

it('switches the place and country heading with the language, without administrative regions', async () => {
  const language = TestBed.inject(LanguageService);
  const selected = TestBed.inject(SelectedLocation);
  language.setLanguage('hu');
  selected.select(exampleLocation);
  stub.state.set(ready());
  const fixture = TestBed.createComponent(Home);
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  const heading = () => element.querySelector('h1')?.textContent?.trim() ?? '';

  expect(heading()).toContain('Example city');

  selected.refine({
    ...exampleLocation,
    translations: {
      hu: { name: 'Példaváros', country: 'Példaország', administrativeAreas: ['Példamegye'] },
      en: {
        name: 'Example City EN',
        country: 'Example Country EN',
        administrativeAreas: ['Example County'],
      },
    },
  });
  await fixture.whenStable();

  expect(heading()).toBe('Példaváros, Példaország');

  language.setLanguage('en');
  await fixture.whenStable();

  expect(heading()).toBe('Example City EN, Example Country EN');
  expect(element.textContent).not.toContain('Example County');
  expect(stub.retry).not.toHaveBeenCalled();
});
