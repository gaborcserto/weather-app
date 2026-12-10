import { createEnvironmentInjector, DestroyRef, EnvironmentInjector } from '@angular/core';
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

/** Includes hidden favorites for the lifetime of a view; the returned function ends it. */
function includeHidden(weather: FavoriteWeather): () => void {
  const view = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
  weather.includeHidden(view.get(DestroyRef));

  return () => view.destroy();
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
    TestBed.tick();

    expect(currentBatch).toHaveBeenCalledTimes(1);
    expect(currentBatch.mock.calls[0]?.[0].map((location) => location.name)).toEqual([
      'Example 1',
      'Example 2',
    ]);
  });

  it('splits more than ten favorites of a page view into bounded batch requests', () => {
    const { currentBatch, store, weather } = setup((locations) =>
      of(locations.map((location) => available(location.latitude))),
    );
    store.restore(Array.from({ length: 12 }, (_, index) => ({ location: place(index) })));
    weather.summaries();
    includeHidden(weather);
    TestBed.tick();

    expect(currentBatch.mock.calls.map(([locations]) => locations.length)).toEqual([10, 2]);
    expect(temperatures(weather)).toEqual(Array.from({ length: 12 }, (_, index) => index));
  });

  it('requests only the first four visible favorites the dashboard shows', () => {
    const { currentBatch, store, weather } = setup((locations) =>
      of(locations.map((location) => available(location.latitude))),
    );
    store.restore(Array.from({ length: 8 }, (_, index) => ({ location: place(index) })));
    weather.summaries();
    TestBed.tick();

    expect(currentBatch).toHaveBeenCalledTimes(1);
    expect(currentBatch.mock.calls[0]?.[0].map((location) => location.latitude)).toEqual([
      0, 1, 2, 3,
    ]);
    expect(weather.summaries().has(place(5).id)).toBe(false);
  });

  it('requests only the favorite a reorder brings onto the dashboard', () => {
    const { currentBatch, store, weather } = setup((locations) =>
      of(locations.map((location) => available(location.latitude))),
    );
    store.restore(Array.from({ length: 6 }, (_, index) => ({ location: place(index) })));
    weather.summaries();
    TestBed.tick();
    store.move(1, 0);
    TestBed.tick();

    expect(currentBatch).toHaveBeenCalledTimes(1);

    store.move(5, 0);
    TestBed.tick();

    expect(currentBatch).toHaveBeenCalledTimes(2);
    expect(currentBatch.mock.calls[1]?.[0].map((location) => location.latitude)).toEqual([5]);

    // The favorite that left the dashboard keeps its weather, so moving it back needs no request.
    store.move(0, 5);
    TestBed.tick();

    expect(currentBatch).toHaveBeenCalledTimes(2);
    expect(weather.summaries().get(place(3).id)?.status).toBe('available');
  });

  it('requests the next eligible favorite when a shown one is hidden or removed', () => {
    const { currentBatch, store, weather } = setup((locations) =>
      of(locations.map((location) => available(location.latitude))),
    );
    store.restore(Array.from({ length: 6 }, (_, index) => ({ location: place(index) })));
    weather.summaries();
    TestBed.tick();
    store.remove(place(1).id);
    TestBed.tick();
    store.remove(place(0).id);
    TestBed.tick();

    expect(currentBatch.mock.calls.map(([locations]) => locations.map((l) => l.latitude))).toEqual([
      [0, 1, 2, 3],
      [4],
      [5],
    ]);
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
    TestBed.tick();

    expect(currentBatch).toHaveBeenCalledTimes(1);
  });

  it('does not request weather when favorites are reordered', () => {
    const { currentBatch, store, weather } = setup((locations) =>
      of(locations.map((_, index) => available(index))),
    );
    store.add(place(1));
    store.add(place(2));
    weather.summaries();
    TestBed.tick();
    store.move(1, 0);
    TestBed.tick();

    expect(currentBatch).toHaveBeenCalledTimes(1);
    expect(weather.summaries().get(place(2).id)?.status).toBe('available');
  });

  it('requests only a newly added favorite while the others have fresh weather', () => {
    const { currentBatch, store, weather } = setup((locations) =>
      of(locations.map((location) => available(location.latitude))),
    );
    store.add(place(1));
    store.add(place(2));
    weather.summaries();
    TestBed.tick();
    store.add(place(3));
    TestBed.tick();

    expect(currentBatch).toHaveBeenCalledTimes(2);
    expect(currentBatch.mock.calls[1]?.[0].map((location) => location.latitude)).toEqual([3]);
    expect(temperatures(weather)).toEqual([1, 2, 3]);
  });

  it('refreshes every visible favorite on the next trigger after a partial load', () => {
    const { currentBatch, store, weather } = setup((locations) =>
      of(locations.map(() => available(5))),
    );
    store.add(place(1));
    weather.summaries();
    TestBed.tick();
    store.add(place(2));
    TestBed.tick();
    weather.retry();
    TestBed.tick();

    expect(currentBatch.mock.calls.map(([locations]) => locations.length)).toEqual([1, 1, 2]);
  });
});

describe('FavoriteWeather with hidden favorites included', () => {
  it('requests only the hidden favorites a view adds, then none after it ends', () => {
    const { currentBatch, store, weather } = setup((locations) =>
      of(locations.map((location) => available(location.latitude))),
    );
    for (let index = 1; index <= 5; index++) {
      store.add(place(index));
    }
    weather.summaries();
    TestBed.tick();
    const release = includeHidden(weather);
    TestBed.tick();

    expect(currentBatch.mock.calls.map(([locations]) => locations.map((l) => l.latitude))).toEqual([
      [1, 2, 3, 4],
      [5],
    ]);
    expect(temperatures(weather)).toEqual([1, 2, 3, 4, 5]);

    store.move(1, 0);
    TestBed.tick();
    release();
    TestBed.tick();

    expect(currentBatch).toHaveBeenCalledTimes(2);
  });

  it('keeps weather of hidden favorites for the next view and drops removed ones', () => {
    const { currentBatch, store, weather } = setup((locations) =>
      of(locations.map((location) => available(location.latitude))),
    );
    for (let index = 1; index <= 5; index++) {
      store.add(place(index));
    }
    weather.summaries();
    const release = includeHidden(weather);
    TestBed.tick();
    release();
    weather.retry();
    TestBed.tick();

    expect(weather.summaries().get(place(2).id)?.status).toBe('available');

    includeHidden(weather);
    TestBed.tick();

    expect(currentBatch).toHaveBeenCalledTimes(2);

    store.remove(place(5).id);
    weather.retry();
    TestBed.tick();

    expect([...weather.summaries().keys()]).toEqual([
      place(1).id,
      place(2).id,
      place(3).id,
      place(4).id,
    ]);
  });

  it('reports unavailability only for favorites the current view requests', () => {
    const { store, weather } = setup((locations) =>
      of(
        locations.map((location): WeatherBatchItem =>
          location.latitude === 5
            ? { status: 'unavailable', reason: 'PROVIDER_TIMEOUT' }
            : available(1),
        ),
      ),
    );
    for (let index = 1; index <= 5; index++) {
      store.add(place(index));
    }
    weather.summaries();
    const release = includeHidden(weather);
    TestBed.tick();

    expect(weather.hasUnavailable()).toBe(true);

    release();
    TestBed.tick();

    expect(weather.hasUnavailable()).toBe(false);
  });
});
