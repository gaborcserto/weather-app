import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import type { WeatherResponse } from '@weather-news/contracts';

import { ApiFailure } from '../core/http/api-failure';
import { provideGateway } from '../core/http/gateway';
import { en } from '../i18n/messages.en';
import { SavedLocation } from '../location/location';
import { SelectedLocation } from '../location/selected-location';
import { currentWeatherView } from './current-presentation';
import { DashboardWeather, DashboardWeatherState, reduceWeather } from './dashboard-weather';

const tokyo: SavedLocation = {
  id: 'JP:35.6895:139.6917',
  name: 'Tokyo',
  country: 'Japan',
  countryCode: 'JP',
  latitude: 35.6895,
  longitude: 139.6917,
  timezone: 'Asia/Tokyo',
  administrativeAreas: ['Tokyo'],
};
const lima: SavedLocation = {
  ...tokyo,
  id: 'PE:x',
  name: 'Lima',
  countryCode: 'PE',
  timezone: 'America/Lima',
};
const freshness = {
  retrievedAt: '2026-12-09T10:00:00Z',
  staleAt: '2026-12-09T10:15:00Z',
  isStale: false,
};

function weather(location: SavedLocation): WeatherResponse {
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
    location: {
      latitude: location.latitude,
      longitude: location.longitude,
      name: location.name,
      country: location.country,
      countryCode: location.countryCode,
      timezone: location.timezone ?? 'UTC',
    },
    current: { status: 'unavailable', reason: 'NO_DATA' },
    precedingDay: { status: 'unavailable', reason: 'NO_DATA' },
    airQuality: { status: 'unavailable', reason: 'NO_DATA' },
    forecast: { status: 'unavailable', reason: 'NO_DATA' },
  };
}

const isWeather = (request: { url: string }): boolean => request.url === '/api/v1/weather';
const isCalendar = (request: { url: string }): boolean => request.url === '/api/v1/calendar/day';

function setup(): { data: DashboardWeather; http: HttpTestingController } {
  TestBed.configureTestingModule({ providers: [provideGateway(), provideHttpClientTesting()] });

  return { data: TestBed.inject(DashboardWeather), http: TestBed.inject(HttpTestingController) };
}

describe('reduceWeather', () => {
  const loading: DashboardWeatherState = { status: 'loading', location: tokyo };
  const failure = new ApiFailure('timeout', true);

  it('keeps the last valid weather when a refresh fails', () => {
    const ready = reduceWeather(loading, { kind: 'success', weather: weather(tokyo) }, tokyo);
    const refreshing = reduceWeather(ready, { kind: 'start' }, tokyo);
    const failed = reduceWeather(refreshing, { kind: 'failure', failure }, tokyo);

    expect(refreshing).toMatchObject({ status: 'ready', refreshing: true });
    expect(failed).toMatchObject({ status: 'ready', refreshing: false, failure });
  });

  it('reports an error when no weather has loaded yet', () => {
    expect(reduceWeather(loading, { kind: 'failure', failure }, tokyo)).toEqual({
      status: 'error',
      location: tokyo,
      failure,
    });
  });
});

describe('DashboardWeather', () => {
  it('stays idle and requests nothing without a selected location', () => {
    const { data, http } = setup();
    TestBed.tick();

    expect(data.state()).toEqual({ status: 'idle' });
    http.expectNone(isWeather);
  });

  it('loads weather, then the calendar for the local date in the location zone', () => {
    // Evening in UTC is already the next morning in Tokyo.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-09T20:00:00Z') });
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const { data, http } = setup();
    TestBed.inject(SelectedLocation).select(tokyo);
    TestBed.tick();

    expect(data.state()).toMatchObject({ status: 'loading', location: tokyo });
    const request = http.expectOne(isWeather);
    expect(request.request.params.get('name')).toBe('Tokyo');
    request.flush(weather(tokyo));
    TestBed.tick();

    expect(data.state()).toMatchObject({ status: 'ready', refreshing: false });
    const calendar = http.expectOne(isCalendar);
    expect(calendar.request.params.get('countryCode')).toBe('JP');
    expect(calendar.request.params.get('date')).toBe('2026-12-10');
  });

  it('requests the calendar for a local date behind the browser date, with its own country', () => {
    // Already 10 December in UTC, still the evening of 9 December in Lima.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-10T02:00:00Z') });
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const { http } = setup();
    TestBed.inject(SelectedLocation).select(lima);
    TestBed.tick();
    http.expectOne(isWeather).flush(weather(lima));
    TestBed.tick();

    const calendar = http.expectOne(isCalendar);
    expect(calendar.request.params.get('date')).toBe('2026-12-09');
    expect(calendar.request.params.get('countryCode')).toBe('PE');
  });

  it('cancels the previous location request and retries on demand', () => {
    const { data, http } = setup();
    const selected = TestBed.inject(SelectedLocation);
    selected.select(tokyo);
    TestBed.tick();
    const first = http.expectOne(isWeather);
    selected.select(lima);
    TestBed.tick();

    expect(first.cancelled).toBe(true);
    http.expectOne(isWeather).flush(null, { status: 503, statusText: 'Unavailable' });
    TestBed.tick();
    expect(data.state()).toMatchObject({ status: 'error', location: lima });

    data.retry();
    TestBed.tick();
    http.expectOne(isWeather).flush(weather(lima));
    TestBed.tick();
    expect(data.state()).toMatchObject({ status: 'ready', location: lima });
  });
  it('marks a failure without any answer as an unreachable Gateway', () => {
    const { data, http } = setup();
    TestBed.inject(SelectedLocation).select(tokyo);
    TestBed.tick();
    http.expectOne(isWeather).error(new ProgressEvent('error'));
    TestBed.tick();

    expect(data.state()).toMatchObject({
      status: 'error',
      failure: { kind: 'unavailable', gatewayUnreachable: true },
    });
  });

  it('asks for the calendar again once weather loads after the backend recovers', () => {
    const { data, http } = setup();
    TestBed.inject(SelectedLocation).select(tokyo);
    TestBed.tick();
    http.expectOne(isWeather).error(new ProgressEvent('error'));
    http.expectOne(isCalendar).error(new ProgressEvent('error'));
    TestBed.tick();
    http.expectNone(isCalendar);

    data.retry();
    TestBed.tick();
    http.expectOne(isWeather).flush(weather(tokyo));
    TestBed.tick();

    expect(http.expectOne(isCalendar).request.params.get('countryCode')).toBe('JP');
  });

  it('does not ask again for a calendar the Gateway rejected', () => {
    const { data, http } = setup();
    TestBed.inject(SelectedLocation).select(tokyo);
    TestBed.tick();
    http.expectOne(isCalendar).flush(null, { status: 400, statusText: 'Bad Request' });
    http.expectOne(isWeather).flush(weather(tokyo));
    TestBed.tick();
    data.retry();
    TestBed.tick();
    http.expectOne(isWeather).flush(weather(tokyo));
    TestBed.tick();

    http.expectNone(isCalendar);
    expect(data.calendar()).toBeNull();
  });
});

describe('currentWeatherView', () => {
  const context = { now: Date.parse('2026-12-09T12:00:00Z'), unit: 'c' as const, text: en };
  const calendar = {
    date: '2026-12-09',
    countryCode: 'JP',
    namedays: { status: 'unsupported' as const },
    holidays: {
      status: 'available' as const,
      holidays: [
        { localName: 'Helyi', englishName: 'English' },
        { localName: null, englishName: 'Only English' },
      ],
      freshness,
    },
  };

  it('uses the location zone and the language for holiday names without translating them', () => {
    const english = currentWeatherView(tokyo, weather(tokyo), calendar, {
      ...context,
      language: 'en',
    });
    const hungarian = currentWeatherView(tokyo, weather(tokyo), calendar, {
      ...context,
      language: 'hu',
    });

    expect(english.time).toEqual({ text: '21:00', datetime: '2026-12-09T12:00:00.000Z' });
    expect(english.date).toEqual({ text: 'Wednesday, December 9', datetime: '2026-12-09' });
    expect(english.holidays).toEqual(['English', 'Only English']);
    expect(hungarian.holidays).toEqual(['Helyi', 'Only English']);
    expect(english.nameDays).toBeUndefined();
  });

  it('shows Hungarian name days for a foreign location unchanged in either language', () => {
    const withNames = {
      ...calendar,
      namedays: { status: 'available' as const, primary: ['Judit', 'Éva'], secondary: ['Ottó'] },
    };
    const english = currentWeatherView(tokyo, weather(tokyo), withNames, {
      ...context,
      language: 'en',
    });
    const hungarian = currentWeatherView(tokyo, weather(tokyo), withNames, {
      ...context,
      language: 'hu',
    });

    expect(english.nameDays).toBe('Judit, Éva');
    expect(hungarian.nameDays).toBe('Judit, Éva');
    expect(english.holidays).toEqual(['English', 'Only English']);
  });

  it('shows no name days for an empty date or a failed lookup', () => {
    const empty = {
      ...calendar,
      namedays: { status: 'available' as const, primary: [], secondary: [] },
    };
    const failed = {
      ...calendar,
      namedays: { status: 'unavailable' as const, reason: 'INTERNAL_ERROR' as const },
    };

    for (const day of [empty, failed]) {
      const view = currentWeatherView(tokyo, weather(tokyo), day, { ...context, language: 'en' });

      expect(view.nameDays).toBeUndefined();
      expect(view.holidays).toEqual(['English', 'Only English']);
    }
  });

  it('leaves unavailable measurements empty instead of estimating them', () => {
    const view = currentWeatherView(tokyo, weather(tokyo), null, { ...context, language: 'en' });

    expect(view).toMatchObject({ temperature: null, condition: null, icon: null });
    expect(view.measurements).toHaveLength(8);
    expect(view.measurements.every((measurement) => measurement.value === null)).toBe(true);
    expect(view.extremes).toBeUndefined();
  });
});
