import { describe, expect, it } from 'vitest';

import type { CurrentWeather, DailyForecast, WeatherResponse } from '@weather-news/contracts';

import { en } from '../../i18n/messages.en';
import { hu } from '../../i18n/messages.hu';
import { type Measurement, type MeasurementContext, measurements } from './measurements';

const freshness = {
  retrievedAt: '2026-12-09T10:00:00.000Z',
  staleAt: '2026-12-09T10:30:00.000Z',
  isStale: false,
};
const current: CurrentWeather = {
  temperature: 6,
  apparentTemperature: 3,
  relativeHumidityPercent: 72,
  dewPoint: 1.4,
  pressure: 1018.6,
  // Hourly values from 04:00 to 10:00 UTC; 07:00 is three hours before the latest.
  pressureHistory: [1022.1, 1021.5, 1021, 1021.4, 1020.2, 1019.3, 1018.6].map((pressure, hour) => ({
    time: `2026-12-09T${String(hour + 4).padStart(2, '0')}:00:00.000Z`,
    pressure,
  })),
  windSpeed: 14,
  windDirectionDegrees: 225,
  windGust: 31,
  cloudCoverPercent: 0,
  precipitation: 0,
  precipitationIntervalSeconds: 900,
  visibility: 8.25,
  uvIndex: 0.4,
  weather: { condition: 'overcast', isDay: true, intensity: null },
  observedAt: '2026-12-09T10:00:00.000Z',
};
const today: DailyForecast = {
  date: '2026-12-09',
  aggregationStart: '2026-12-08T23:00:00.000Z',
  aggregationEnd: '2026-12-09T23:00:00.000Z',
  minimumTemperature: -1,
  maximumTemperature: 7,
  precipitation: 1.25,
  maximumHourlyPrecipitationProbabilityPercent: 40,
  weather: { condition: 'rain', isDay: null, intensity: 'light' },
  sunrise: '2026-12-09T06:20:00.000Z',
  sunset: '2026-12-09T14:50:00.000Z',
  maximumUvIndex: 1.2,
};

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
    location: {
      latitude: 47.5,
      longitude: 19.04,
      name: 'Budapest',
      country: 'Hungary',
      countryCode: 'HU',
      timezone: 'Europe/Budapest',
    },
    current: { status: 'available', data: current, freshness },
    forecast: { status: 'available', data: [today], freshness },
    precedingDay: { status: 'unavailable', reason: 'NO_DATA' },
    airQuality: {
      status: 'available',
      data: {
        europeanAqi: 47,
        pm2_5: 12.34,
        pm10: null,
        nitrogenDioxide: 20,
        ozone: 50,
        observedAt: '2026-12-09T10:00:00.000Z',
      },
      freshness,
    },
    ...overrides,
  };
}

const english: MeasurementContext = {
  now: Date.parse('2026-12-09T10:35:00.000Z'),
  unit: 'c',
  language: 'en',
  text: en,
};
const hungarian: MeasurementContext = { ...english, language: 'hu', text: hu };

function texts(card: Measurement): string[] {
  return card.notes.map((note) => note.text);
}

function find<K extends Measurement['kind']>(
  cards: readonly Measurement[],
  kind: K,
): Measurement & { readonly kind: K } {
  const match = cards.find(
    (item): item is Measurement & { readonly kind: K } => item.kind === kind,
  );

  if (!match) {
    throw new Error(`Missing ${kind} card`);
  }

  return match;
}

describe('measurements', () => {
  it('lists the eight cards in display order, sunrise and sunset last', () => {
    expect(measurements(response(), today, english).map(({ kind }) => kind)).toEqual([
      'humidity',
      'wind',
      'pressure',
      'precipitation',
      'uv',
      'air-quality',
      'cloud-cover',
      'sun',
    ]);
  });

  it('keeps every card unavailable without data instead of showing zero', () => {
    const cards = measurements(
      response({
        current: { status: 'unavailable', reason: 'PROVIDER_TIMEOUT' },
        forecast: { status: 'unavailable', reason: 'NO_DATA' },
        airQuality: { status: 'unavailable', reason: 'PROVIDER_UNAVAILABLE' },
      }),
      null,
      english,
    );

    expect(cards).toHaveLength(8);
    expect(cards.every(({ value }) => value === null)).toBe(true);
    expect(cards.every(({ machineValue }) => machineValue === null)).toBe(true);
    expect(cards.every(({ step }) => step === null)).toBe(true);
    expect(cards.flatMap(({ notes }) => notes)).toEqual([]);
    expect(find(cards, 'humidity').fraction).toBeNull();
    expect(find(cards, 'wind').directionDegrees).toBeNull();
    expect(find(cards, 'sun').solar).toBeNull();
  });

  it('shows measured zeros as values', () => {
    const cards = measurements(response(), today, english);

    expect(find(cards, 'cloud-cover')).toMatchObject({
      value: '0',
      unit: '%',
      caption: null,
      fraction: 0,
    });
    expect(find(cards, 'precipitation')).toMatchObject({
      value: '0',
      machineValue: '0',
      caption: 'Last 15 min',
    });
  });

  it('describes humidity with the dew point in the selected temperature unit', () => {
    const celsius = find(measurements(response(), today, english), 'humidity');
    const fahrenheit = find(measurements(response(), today, { ...english, unit: 'f' }), 'humidity');

    expect(celsius).toMatchObject({ value: '72', unit: '%', fraction: 0.72 });
    expect(texts(celsius)).toEqual(['Dew point 1°']);
    expect(texts(fahrenheit)).toEqual(['Dew point 35°']);
  });

  it('names the wind source direction once, with its exact bearing, and keeps gusts in km/h', () => {
    const wind = find(measurements(response(), today, english), 'wind');
    const magyar = find(measurements(response(), today, hungarian), 'wind');

    // The caption names the direction and its exact bearing; the only note states the gusts.
    expect(wind).toMatchObject({
      value: '14',
      unit: 'km/h',
      caption: 'Southwest · 225°',
      directionDegrees: 225,
    });
    expect(texts(wind)).toEqual(['Gusts 31 km/h']);
    expect(magyar.caption).toBe('Délnyugat · 225°');
  });

  it('reports calm air with a localized caption and no direction to draw or name', () => {
    const base = response();
    const calm: WeatherResponse = {
      ...base,
      current:
        base.current.status === 'available'
          ? { ...base.current, data: { ...base.current.data, windSpeed: 0.4 } }
          : base.current,
    };
    const wind = find(measurements(calm, today, english), 'wind');
    const magyar = find(measurements(calm, today, hungarian), 'wind');

    expect(wind).toMatchObject({ value: '0', caption: 'Calm', directionDegrees: null });
    expect(texts(wind)).toEqual(['Gusts 31 km/h']);
    expect(magyar.caption).toBe('Szélcsend');
  });

  it('gives English and Hungarian the same card order, values, steps and visual positions', () => {
    // Only the words may differ: the layout is driven by these fields, which must match.
    const layout = (context: MeasurementContext) =>
      measurements(response(), today, context).map((card) => ({
        kind: card.kind,
        step: card.step,
        hasValue: card.value !== null,
        hasCaption: card.caption !== null,
        notes: card.notes.length,
        fraction: 'fraction' in card ? card.fraction : null,
        chancePercent: card.kind === 'precipitation' ? card.chancePercent : null,
      }));

    expect(layout(hungarian)).toEqual(layout(english));
  });

  it('keys notes by the fact they state, unchanged by language and unit', () => {
    const keys = (context: MeasurementContext) =>
      measurements(response(), today, context).map((card) => card.notes.map((note) => note.key));

    expect(keys(english)).toEqual(keys(hungarian));
    expect(keys({ ...english, unit: 'f' })).toEqual(keys(english));
    expect(find(measurements(response(), today, english), 'wind').notes).toEqual([
      { key: 'gusts', text: 'Gusts 31 km/h' },
    ]);
  });

  it('states the three-hour pressure tendency and change in words beside the history', () => {
    const pressure = find(measurements(response(), today, english), 'pressure');
    const magyar = find(measurements(response(), today, hungarian), 'pressure');

    expect(pressure).toMatchObject({
      value: '1,019',
      machineValue: '1019',
      unit: 'hPa',
      caption: 'Falling',
    });
    expect(texts(pressure)).toEqual([expect.stringMatching(/^[-−]2.8 hPa over the last 3 hours$/)]);
    expect(pressure.history.map(({ share }) => share)).toEqual(
      [0, 1, 2, 3, 4, 5, 6].map((hour) => hour / 6),
    );
    expect(magyar.caption).toBe('Csökkenő');
    expect(texts(magyar)).toEqual([expect.stringMatching(/^[-−]2,8 hPa az elmúlt 3 órában$/)]);
  });

  it('keeps the plain pressure dial and states no tendency without a current history', () => {
    const weather = response({
      current: { status: 'available', data: { ...current, pressureHistory: [] }, freshness },
    });
    const pressure = find(measurements(weather, today, english), 'pressure');

    expect(pressure).toMatchObject({ value: '1,019', caption: null, notes: [], history: [] });
    expect(pressure.fraction).toBeCloseTo(0.6075);
  });

  it('classifies the current UV index and adds the daily maximum as context', () => {
    const uv = find(measurements(response(), today, english), 'uv');

    expect(uv).toMatchObject({ value: '0', caption: 'Low', step: 1, unit: null });
    expect(texts(uv)).toEqual(['Daily maximum 1']);
  });

  it('falls back to the labelled daily UV maximum when the current index is missing', () => {
    const weather = response({
      current: { status: 'available', data: { ...current, uvIndex: null }, freshness },
    });
    const uv = find(measurements(weather, { ...today, maximumUvIndex: 8.6 }, english), 'uv');

    expect(uv).toMatchObject({ value: '9', caption: 'Very high', step: 4 });
    expect(texts(uv)).toEqual(['Today’s maximum']);
  });

  it('labels the chance indicator separately from the amount and the daily total', () => {
    const precipitation = find(measurements(response(), today, english), 'precipitation');
    const unreported = find(
      measurements(
        response(),
        { ...today, maximumHourlyPrecipitationProbabilityPercent: null },
        english,
      ),
      'precipitation',
    );

    // A zero amount over the last 15 minutes stands beside a nonzero chance for the whole day.
    expect(precipitation).toMatchObject({
      value: '0',
      unit: 'mm',
      caption: 'Last 15 min',
      chancePercent: { text: '40%', value: '40' },
      notesTitle: 'Today’s forecast',
    });
    expect(texts(precipitation)).toEqual(['Total 1.3\u00a0mm']);
    expect(precipitation.chance).toBeCloseTo(0.4);
    expect(precipitation.chanceDescription).toBe(
      'Maximum hourly precipitation probability today: 40%',
    );
    expect(unreported).toMatchObject({ chance: null, chancePercent: null });
    expect(texts(unreported)).toEqual(['Total 1.3\u00a0mm']);
  });

  it('names the precipitation periods in Hungarian and drops the forecast title without a forecast', () => {
    const magyar = find(measurements(response(), today, hungarian), 'precipitation');
    const withoutForecast = find(measurements(response(), null, english), 'precipitation');

    expect(magyar).toMatchObject({ caption: 'Elmúlt 15 perc', notesTitle: 'Mai előrejelzés' });
    expect(texts(magyar)).toEqual(['Összesen 1,3\u00a0mm']);
    expect(magyar.chanceDescription).toBe('A mai legmagasabb óránkénti csapadékvalószínűség: 40%');
    expect(withoutForecast).toMatchObject({
      value: '0',
      notes: [],
      notesTitle: null,
      chance: null,
    });
  });

  it('reports cloud cover as a percentage without a category, and rejects an impossible percentage', () => {
    const cloudy = (cloudCoverPercent: number | null, context: MeasurementContext) =>
      find(
        measurements(
          response({
            current: { status: 'available', data: { ...current, cloudCoverPercent }, freshness },
          }),
          today,
          context,
        ),
        'cloud-cover',
      );

    expect(cloudy(40, english)).toMatchObject({
      value: '40',
      caption: null,
      fraction: 0.4,
    });
    expect(cloudy(100, hungarian)).toMatchObject({ caption: null, fraction: 1 });
    expect(cloudy(0, english)).toMatchObject({ value: '0', caption: null, fraction: 0 });
    expect(cloudy(140, english)).toMatchObject({ value: null, caption: null, fraction: null });
    expect(cloudy(null, english)).toMatchObject({ value: null, caption: null, fraction: null });
  });

  it('labels air quality with the European AQI scale and its band, not a 0–500 AQI', () => {
    const quality = find(measurements(response(), today, english), 'air-quality');

    expect(quality).toMatchObject({
      value: '47',
      unit: 'European AQI',
      caption: 'Moderate',
      step: 3,
      // Positioned on the 0–120 display range, whose extra tail holds the extremely poor band.
      fraction: 47 / 120,
    });
    expect(texts(quality)).toEqual(['PM2.5 12.3 µg/m³']);
  });

  it('places the sun on the daylight period in the location time zone', () => {
    const sun = find(measurements(response(), today, english), 'sun');

    expect(sun).toMatchObject({ value: '8h 30m', machineValue: null });
    expect(sun.solar).toMatchObject({
      phase: 'day',
      polar: false,
      endpoints: [
        { name: 'Sunrise', time: { text: '07:20', datetime: today.sunrise } },
        { name: 'Sunset', time: { text: '15:50', datetime: today.sunset } },
      ],
      duration: { label: 'Daylight', value: '8h 30m' },
      countdown: null,
      description: '50% of daylight passed',
    });
    expect(sun.solar?.progress).toBeCloseTo(0.5);
    const magyarSun = find(measurements(response(), today, hungarian), 'sun');

    expect(magyarSun.value).toBe('8 ó 30 p');
    expect(magyarSun.solar?.duration).toEqual({ label: 'Nappal', value: '8 ó 30 p' });
  });

  it('spans the night from sunset to the next sunrise across the date change', () => {
    const tomorrow = {
      ...today,
      date: '2026-12-10',
      sunrise: '2026-12-10T06:21:00.000Z',
      sunset: '2026-12-10T14:50:00.000Z',
    };
    const weather = response({
      forecast: { status: 'available', data: [today, tomorrow], freshness },
    });
    const evening = { ...english, now: Date.parse('2026-12-09T21:00:00.000Z') };
    const sun = find(measurements(weather, today, evening), 'sun');

    expect(sun.solar).toMatchObject({
      phase: 'night',
      endpoints: [
        { name: 'Sunset', time: { text: '15:50' } },
        { name: 'Sunrise', time: { text: '07:21' } },
      ],
      duration: { label: 'Nighttime', value: '15h 31m' },
      countdown: null,
    });
    expect(sun.solar?.progress).toBeCloseTo(370 / 931);
  });

  it('keeps an unreported night endpoint unknown instead of estimating it', () => {
    const dawn = { ...english, now: Date.parse('2026-12-09T04:20:00.000Z') };
    const sun = find(measurements(response(), today, dawn), 'sun');

    expect(sun.solar).toMatchObject({
      phase: 'night',
      progress: null,
      endpoints: [
        { name: 'Sunset', time: null },
        { name: 'Sunrise', time: { text: '07:20' } },
      ],
      duration: null,
      countdown: 'Sunrise in 2h 0m',
      description: null,
    });
  });

  it('places the night after midnight between the preceding sunset and the next sunrise', () => {
    // 00:30 on 10 December in Europe/Budapest; the forecast starts on that local date.
    const tomorrow = {
      ...today,
      date: '2026-12-10',
      sunrise: '2026-12-10T06:21:00.000Z',
      sunset: '2026-12-10T14:49:00.000Z',
    };
    const weather = response({
      forecast: { status: 'available', data: [tomorrow], freshness },
      precedingDay: {
        status: 'available',
        freshness,
        data: { date: today.date, sunrise: today.sunrise, sunset: today.sunset },
      },
    });
    const midnight = { ...english, now: Date.parse('2026-12-09T23:30:00.000Z') };
    const sun = find(measurements(weather, tomorrow, midnight), 'sun');

    expect(sun.solar).toMatchObject({
      phase: 'night',
      endpoints: [
        { name: 'Sunset', time: { text: '15:50', datetime: today.sunset } },
        { name: 'Sunrise', time: { text: '07:21', datetime: tomorrow.sunrise } },
      ],
      duration: { label: 'Nighttime', value: '15h 31m' },
      countdown: null,
    });
    // 8h 40m of the 15h 31m night have passed.
    expect(sun.solar?.progress).toBeCloseTo(520 / 931);
  });

  it('keeps the countdown and no marker after midnight when the preceding sunset is missing', () => {
    const tomorrow = {
      ...today,
      date: '2026-12-10',
      sunrise: '2026-12-10T06:21:00.000Z',
      sunset: '2026-12-10T14:49:00.000Z',
    };
    const weather = response({
      forecast: { status: 'available', data: [tomorrow], freshness },
      precedingDay: { status: 'unavailable', reason: 'NO_DATA' },
    });
    const midnight = { ...english, now: Date.parse('2026-12-09T23:30:00.000Z') };
    const sun = find(measurements(weather, tomorrow, midnight), 'sun');

    expect(sun.solar).toMatchObject({
      phase: 'night',
      progress: null,
      endpoints: [
        { name: 'Sunset', time: null },
        { name: 'Sunrise', time: { text: '07:21' } },
      ],
      duration: null,
      countdown: 'Sunrise in 6h 51m',
      description: null,
    });
  });

  it('reads missing events as polar only at polar latitudes', () => {
    const polarDay = { ...today, sunrise: null, sunset: null };
    const arctic = response({
      location: { ...response().location, latitude: 78.2, timezone: 'Arctic/Longyearbyen' },
      forecast: { status: 'available', data: [polarDay], freshness },
    });
    const temperate = response({
      forecast: { status: 'available', data: [polarDay], freshness },
    });
    const polar = find(measurements(arctic, polarDay, english), 'sun');

    expect(polar.solar).toMatchObject({ polar: true, phase: 'day', endpoints: null });
    expect(polar.value).toBe('Polar day: the sun does not set today');
    expect(find(measurements(temperate, polarDay, english), 'sun').solar).toBeNull();
  });

  it('treats missing or inverted sun times as unavailable outside polar regions', () => {
    const missing = response({
      forecast: { status: 'available', data: [{ ...today, sunrise: null }], freshness },
    });
    const inverted = response({
      forecast: {
        status: 'available',
        data: [{ ...today, sunset: '2026-12-09T05:00:00.000Z' }],
        freshness,
      },
    });

    expect(find(measurements(missing, today, english), 'sun')).toMatchObject({
      value: null,
      solar: null,
    });
    expect(find(measurements(inverted, today, english), 'sun').value).toBeNull();
  });
});
