import { TestBed } from '@angular/core/testing';
import { Observable, of, Subject, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { WEATHER_UNIT_PROFILES, type WeatherBatchItem } from '@weather-news/contracts';

import { SavedLocation } from '../location/location';
import { WeatherApi, WeatherLocation } from '../weather/weather-api';
import { batches, FavoriteWeather } from './favorite-weather';
import { FavoritesStore } from './favorites-store';

function place(index: number): SavedLocation {
  return {
    id: `XX:${index}.0000:0.0000`,
    name: `Example ${index}`,
    country: 'Example',
    countryCode: 'XX',
    latitude: index,
    longitude: 0,
    timezone: 'UTC',
    administrativeAreas: [],
  };
}

function available(temperature: number): WeatherBatchItem {
  return {
    status: 'available',
    data: {
      unitSystem: 'metric',
      units: WEATHER_UNIT_PROFILES.metric,
      location: {
        name: 'Example',
        country: 'Example',
        countryCode: 'XX',
        latitude: 0,
        longitude: 0,
        timezone: 'UTC',
      },
      temperature,
      weather: { condition: 'clear', isDay: true, intensity: null },
      observedAt: '2026-12-09T10:00:00Z',
      freshness: {
        retrievedAt: '2026-12-09T10:00:00Z',
        staleAt: '2026-12-09T10:15:00Z',
        isStale: false,
      },
    },
  };
}

type Respond = (locations: readonly WeatherLocation[]) => Observable<readonly WeatherBatchItem[]>;

function setup(respond: Respond) {
  const currentBatch = vi.fn(respond);
  TestBed.overrideProvider(WeatherApi, { useValue: { currentBatch } });
  const store = TestBed.inject(FavoritesStore);
  const weather = TestBed.inject(FavoriteWeather);

  return { currentBatch, store, weather };
}

function temperatures(weather: FavoriteWeather): (number | null | string)[] {
  return [...weather.summaries().values()].map((state) =>
    state.status === 'available' ? state.summary.temperature : state.status,
  );
}

describe('batches', () => {
  it('splits into request-sized groups in order', () => {
    expect(batches([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(batches([], 10)).toEqual([]);
  });
});

describe('FavoriteWeather', () => {
  it('makes no request without visible favorites and never requests hidden ones', () => {
    const { currentBatch, store, weather } = setup((locations) =>
      of(locations.map(() => available(1))),
    );
    weather.summaries();
    TestBed.tick();

    expect(currentBatch).not.toHaveBeenCalled();

    store.add(place(1));
    store.add(place(2));
    store.setVisible(place(2).id, false);
    TestBed.tick();

    expect(currentBatch).toHaveBeenCalledTimes(1);
    expect(currentBatch.mock.calls[0]?.[0].map((location) => location.name)).toEqual(['Example 1']);
  });

  it('splits more than ten visible favorites into bounded batch requests', () => {
    const { currentBatch, store, weather } = setup((locations) =>
      of(locations.map((location) => available(location.latitude))),
    );
    store.restore(
      Array.from({ length: 12 }, (_, index) => ({ location: place(index), visible: true })),
    );
    weather.summaries();
    TestBed.tick();

    expect(currentBatch.mock.calls.map(([locations]) => locations.length)).toEqual([10, 2]);
    expect(temperatures(weather)).toEqual(Array.from({ length: 12 }, (_, index) => index));
  });

  it('keeps earlier weather when a refresh fails and retries on request', () => {
    let response: Observable<readonly WeatherBatchItem[]> = of([available(5), available(6)]);
    const { currentBatch, store, weather } = setup(() => response);
    store.add(place(1));
    store.add(place(2));
    weather.summaries();
    TestBed.tick();

    response = throwError(() => new Error('offline'));
    weather.retry();
    TestBed.tick();

    expect(temperatures(weather)).toEqual([5, 6]);
    expect(weather.hasUnavailable()).toBe(false);

    response = of([available(7), { status: 'unavailable', reason: 'PROVIDER_TIMEOUT' }]);
    weather.retry();
    TestBed.tick();

    expect(currentBatch).toHaveBeenCalledTimes(3);
    expect(temperatures(weather)).toEqual([7, 6]);
  });

  it('marks favorites without any weather unavailable and ignores retries while loading', () => {
    const pending = new Subject<readonly WeatherBatchItem[]>();
    const { currentBatch, store, weather } = setup(() => pending);
    store.add(place(1));
    weather.summaries();
    TestBed.tick();
    weather.retry();

    expect(currentBatch).toHaveBeenCalledTimes(1);

    pending.error(new Error('unavailable'));
    TestBed.tick();

    expect(temperatures(weather)).toEqual(['unavailable']);
    expect(weather.hasUnavailable()).toBe(true);
  });

  it('does not reload when a favorite is hidden and the rest already have fresh weather', () => {
    const { currentBatch, store, weather } = setup((locations) =>
      of(locations.map(() => available(3))),
    );
    store.add(place(1));
    store.add(place(2));
    weather.summaries();
    TestBed.tick();
    store.setVisible(place(2).id, false);
    TestBed.tick();

    expect(currentBatch).toHaveBeenCalledTimes(1);
  });
});
