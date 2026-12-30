import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { provideGateway } from '../core/http/gateway';
import { LanguageService } from '../language.service';
import {
  CurrentLocation,
  GeolocationOutcome,
  POSITION_OPTIONS,
  roundCoordinate,
} from './current-location';
import { locationId, SavedLocation } from './location';
import { SelectedLocation } from './selected-location';

const freshness = {
  retrievedAt: '2026-12-10T10:00:00.000Z',
  staleAt: '2026-12-11T10:00:00.000Z',
  isStale: false,
};

const place = {
  latitude: 47.5,
  longitude: 19.04,
  name: 'Budapest',
  country: 'Hungary',
  countryCode: 'HU',
  administrativeAreas: [],
  timezone: null,
};

const earlier: SavedLocation = {
  id: locationId('HU', 46.07, 18.23),
  name: 'Pécs',
  country: 'Hungary',
  countryCode: 'HU',
  latitude: 46.07,
  longitude: 18.23,
  timezone: 'Europe/Budapest',
  administrativeAreas: ['Baranya'],
};

type Success = (position: GeolocationPosition) => void;
type Failure = (error: GeolocationPositionError) => void;

interface Device {
  readonly watchPosition: ReturnType<typeof vi.fn<Geolocation['watchPosition']>>;
  readonly clearWatch: ReturnType<typeof vi.fn<Geolocation['clearWatch']>>;
  succeed(latitude: number, longitude: number): void;
  fail(code: number): void;
}

/**
 * A controllable device: the browser answers only when a test says so, so an unanswered call
 * stands for a permission prompt that is still open. Answers after `clearWatch` are dropped, as
 * browsers do.
 */
function stubDevice(permission?: PermissionState): Device {
  let success: Success | undefined;
  let failure: Failure | null | undefined;
  let active = 0;
  const watchPosition = vi.fn<Geolocation['watchPosition']>((onSuccess, onError) => {
    success = onSuccess;
    failure = onError;
    active = watchPosition.mock.calls.length;

    return active;
  });
  const clearWatch = vi.fn<Geolocation['clearWatch']>((id) => {
    if (id === active) {
      active = 0;
    }
  });

  Object.defineProperty(window.navigator, 'geolocation', {
    configurable: true,
    value: { watchPosition, clearWatch },
  });

  if (permission) {
    Object.defineProperty(window.navigator, 'permissions', {
      configurable: true,
      value: { query: () => Promise.resolve({ state: permission }) },
    });
  }

  return {
    watchPosition,
    clearWatch,
    succeed: (latitude, longitude) => {
      if (active) {
        success?.({ coords: { latitude, longitude } } as GeolocationPosition);
      }
    },
    fail: (code) => {
      if (active) {
        failure?.({ code } as GeolocationPositionError);
      }
    },
  };
}

function setup() {
  TestBed.configureTestingModule({ providers: [provideGateway(), provideHttpClientTesting()] });
  TestBed.inject(LanguageService).setLanguage('hu');

  return {
    service: TestBed.inject(CurrentLocation),
    selected: TestBed.inject(SelectedLocation),
    http: TestBed.inject(HttpTestingController),
  };
}

const isReverse = (request: { url: string }): boolean =>
  request.url === '/api/v1/geocoding/reverse';

async function flushMicrotasks(): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
}

describe('roundCoordinate', () => {
  it('keeps about one kilometre of precision', () => {
    expect(roundCoordinate(47.497_912)).toBe(47.5);
    expect(roundCoordinate(-19.044_9)).toBe(-19.04);
  });
});

describe('CurrentLocation', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(window.navigator, 'geolocation');
    Reflect.deleteProperty(window.navigator, 'permissions');
    Reflect.deleteProperty(window, 'isSecureContext');
  });

  it('with permission already granted, names one coarse reading in the UI language', async () => {
    const device = stubDevice('granted');
    const { service, http } = setup();
    const outcome = service.locate();

    expect(service.pending()).toBe(true);
    expect(device.watchPosition).toHaveBeenCalledWith(
      expect.any(Function),
      expect.any(Function),
      POSITION_OPTIONS,
    );

    device.succeed(47.497_912, 19.040_235);
    await flushMicrotasks();
    const request = http.expectOne(isReverse);

    expect(request.request.params.get('latitude')).toBe('47.5');
    expect(request.request.params.get('longitude')).toBe('19.04');
    expect(request.request.params.get('language')).toBe('hu');
    const extent = { south: 47.35, west: 18.93, north: 47.61, east: 19.34 };
    request.flush({ location: { ...place, latitude: 47.4979, extent }, freshness });

    await expect(outcome).resolves.toEqual<GeolocationOutcome>({
      status: 'located',
      location: expect.objectContaining({
        id: locationId('HU', 47.5, 19.04),
        name: 'Budapest',
        latitude: 47.5,
        longitude: 19.04,
        extent,
        origin: 'position',
      }),
    });
    expect(service.pending()).toBe(false);
    expect(device.clearWatch).toHaveBeenCalledWith(1);
  });

  it('waits for an open permission prompt without timing out, then uses the newly granted position', async () => {
    const device = stubDevice('prompt');
    const { service, http } = setup();
    const outcome = service.locate();

    // The user reads the prompt for minutes; the browser's own timeout has not started yet.
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(service.pending()).toBe(true);

    device.succeed(47.5, 19.04);
    await flushMicrotasks();
    http.expectOne(isReverse).flush({ location: place, freshness });

    await expect(outcome).resolves.toMatchObject({ status: 'located' });
    expect(service.pending()).toBe(false);
  });

  it('leaves the acquisition timeout to the browser, which starts it once permission is granted', () => {
    expect(POSITION_OPTIONS).toEqual({
      enableHighAccuracy: false,
      timeout: 10_000,
      maximumAge: 300_000,
    });
  });

  it.each([
    [2, 'unavailable'],
    [3, 'timeout'],
  ])('maps position error code %i to %s without a reverse request', async (code, reason) => {
    const device = stubDevice('granted');
    const { service, http, selected } = setup();
    selected.select(earlier);
    const outcome = service.locate();

    device.fail(code);

    await expect(outcome).resolves.toEqual({ status: 'failed', reason });
    expect(selected.location()).toBe(earlier);
    expect(service.pending()).toBe(false);
    expect(device.clearWatch).toHaveBeenCalledTimes(1);
    http.expectNone(isReverse);
  });

  it.each<[string, PermissionState | undefined, string]>([
    ['a blocked permission', 'denied', 'denied'],
    ['a prompt closed without a decision', 'prompt', 'dismissed'],
    ['a device refusal while the site is allowed', 'granted', 'unavailable'],
    ['a denial without the Permissions API', undefined, 'denied'],
  ])('reports %s as %s', async (_label, permission, reason) => {
    const device = stubDevice(permission);
    const { service, http } = setup();
    const outcome = service.locate();

    device.fail(1);

    await expect(outcome).resolves.toEqual({ status: 'failed', reason });
    expect(service.pending()).toBe(false);
    http.expectNone(isReverse);
  });

  it('asks the browser again on each attempt, so a granted permission replaces an earlier denial', async () => {
    const device = stubDevice('denied');
    const { service, http } = setup();

    const denied = service.locate();
    device.fail(1);
    await expect(denied).resolves.toEqual({ status: 'failed', reason: 'denied' });

    Object.defineProperty(window.navigator, 'permissions', {
      configurable: true,
      value: { query: () => Promise.resolve({ state: 'granted' }) },
    });
    const retried = service.locate();
    device.succeed(47.497_912, 19.040_235);
    await flushMicrotasks();
    http.expectOne(isReverse).flush({ location: place, freshness });

    await expect(retried).resolves.toMatchObject({ status: 'located' });
    expect(device.watchPosition).toHaveBeenCalledTimes(2);
  });

  it('reports a missing Geolocation API as unsupported', async () => {
    const { service } = setup();

    await expect(service.locate()).resolves.toEqual({ status: 'failed', reason: 'unsupported' });
    expect(service.pending()).toBe(false);
  });

  it('reports an insecure context without asking for the position', async () => {
    const device = stubDevice();
    Object.defineProperty(window, 'isSecureContext', { configurable: true, value: false });
    const { service } = setup();

    await expect(service.locate()).resolves.toEqual({ status: 'failed', reason: 'insecure' });
    expect(device.watchPosition).not.toHaveBeenCalled();
  });

  it.each([
    ['no named place', { location: null, freshness }, 'not-found'],
    [
      'a place without a country',
      { location: { ...place, country: null }, freshness },
      'not-found',
    ],
  ])('reports %s as not found', async (_label, body, reason) => {
    const device = stubDevice('granted');
    const { service, http } = setup();
    const outcome = service.locate();

    device.succeed(40, -30);
    await flushMicrotasks();
    http.expectOne(isReverse).flush(body);

    await expect(outcome).resolves.toEqual({ status: 'failed', reason });
    expect(service.pending()).toBe(false);
  });

  it('reports a Gateway failure as a lookup failure and a lost connection as offline', async () => {
    const device = stubDevice('granted');
    const { service, http } = setup();
    const failed = service.locate();

    device.succeed(47.5, 19.04);
    await flushMicrotasks();
    http
      .expectOne(isReverse)
      .flush({ code: 'PROVIDER_UNAVAILABLE' }, { status: 503, statusText: 'Unavailable' });

    await expect(failed).resolves.toEqual({ status: 'failed', reason: 'failed' });

    const offline = service.locate();
    device.succeed(47.5, 19.04);
    await flushMicrotasks();
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, value: false });

    try {
      http.expectOne(isReverse).error(new ProgressEvent('error'), { status: 0 });

      await expect(offline).resolves.toEqual({ status: 'failed', reason: 'offline' });
    } finally {
      Reflect.deleteProperty(window.navigator, 'onLine');
    }
  });

  it('starts a fresh reading when retried after a failure', async () => {
    const device = stubDevice('granted');
    const { service, http } = setup();
    const first = service.locate();

    device.fail(3);
    await expect(first).resolves.toEqual({ status: 'failed', reason: 'timeout' });

    const retry = service.locate();

    expect(device.watchPosition).toHaveBeenCalledTimes(2);
    device.succeed(47.5, 19.04);
    await flushMicrotasks();
    http.expectOne(isReverse).flush({ location: place, freshness });

    await expect(retry).resolves.toMatchObject({ status: 'located' });
  });

  it('ignores a second request while one is pending', async () => {
    const device = stubDevice('granted');
    const { service, http } = setup();
    const first = service.locate();

    await expect(service.locate()).resolves.toEqual({ status: 'ignored' });
    expect(device.watchPosition).toHaveBeenCalledTimes(1);

    device.succeed(47.5, 19.04);
    await flushMicrotasks();
    http.expectOne(isReverse).flush({ location: place, freshness });

    await expect(first).resolves.toMatchObject({ status: 'located' });
  });

  it('abandons the reading when a location is chosen while the position is pending', async () => {
    const device = stubDevice('prompt');
    const { service, http, selected } = setup();
    const outcome = service.locate();

    selected.select(earlier);

    await expect(outcome).resolves.toEqual({ status: 'ignored' });
    expect(service.pending()).toBe(false);
    expect(device.clearWatch).toHaveBeenCalledWith(1);

    device.succeed(47.5, 19.04);
    await flushMicrotasks();
    http.expectNone(isReverse);
    expect(selected.location()).toBe(earlier);
  });

  it('cancels the reverse lookup when a location is chosen while it runs', async () => {
    const device = stubDevice('granted');
    const { service, http, selected } = setup();
    const outcome = service.locate();

    device.succeed(47.5, 19.04);
    await flushMicrotasks();
    const request = http.expectOne(isReverse);
    selected.select(earlier);

    await expect(outcome).resolves.toEqual({ status: 'ignored' });
    expect(request.cancelled).toBe(true);
    expect(selected.location()).toBe(earlier);
  });
});
