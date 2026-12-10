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
  it('lists all nine cards in display order', () => {
    expect(measurements(response(), today, english).map(({ kind }) => kind)).toEqual([
      'humidity',
      'wind',
      'pressure',
      'uv',
      'visibility',
      'precipitation',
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

    expect(cards).toHaveLength(9);
    expect(cards.every(({ value }) => value === null)).toBe(true);
    expect(cards.every(({ level }) => level === null)).toBe(true);
    expect(cards.flatMap(({ notes }) => notes)).toEqual([]);
    expect(find(cards, 'humidity').fraction).toBeNull();
    expect(find(cards, 'wind').directionDegrees).toBeNull();
    expect(find(cards, 'sun').daylight).toBeNull();
  });

  it('shows measured zeros as values', () => {
    const cards = measurements(response(), today, english);

    expect(find(cards, 'cloud-cover')).toMatchObject({ value: '0', unit: '%', fraction: 0 });
    expect(find(cards, 'precipitation')).toMatchObject({ value: '0', caption: 'Last 15 min' });
  });

  it('describes humidity with the dew point in the selected temperature unit', () => {
    const celsius = find(measurements(response(), today, english), 'humidity');
    const fahrenheit = find(measurements(response(), today, { ...english, unit: 'f' }), 'humidity');

    expect(celsius).toMatchObject({ value: '72', unit: '%', fraction: 0.72 });
    expect(celsius.notes).toEqual(['Dew point 1°']);
    expect(fahrenheit.notes).toEqual(['Dew point 35°']);
  });

  it('names the wind source direction once, in the notes, and keeps gusts in km/h', () => {
    const wind = find(measurements(response(), today, english), 'wind');
    const magyar = find(measurements(response(), today, hungarian), 'wind');

    // The compass shows the direction; an abbreviated caption would only repeat the note.
    expect(wind).toMatchObject({
      value: '14',
      unit: 'km/h',
      caption: null,
      directionDegrees: 225,
    });
    expect(wind.notes).toEqual(['Gusts 31 km/h', 'Wind from the southwest (225°)']);
    expect(magyar.notes).toContain('Szélirány: délnyugat (225°)');
  });

  it('formats pressure for the language and labels the scale ends in words', () => {
    const pressure = find(measurements(response(), today, english), 'pressure');
    const magyar = find(measurements(response(), today, hungarian), 'pressure');

    expect(pressure).toMatchObject({ value: '1,019', unit: 'hPa', scaleLabels: ['Low', 'High'] });
    expect(pressure.fraction).toBeCloseTo(0.6075);
    expect(pressure.notes).toEqual([]);
    expect(magyar.scaleLabels).toEqual(['Alacsony', 'Magas']);
  });

  it('classifies the current UV index and adds the daily maximum as context', () => {
    const uv = find(measurements(response(), today, english), 'uv');

    expect(uv).toMatchObject({ value: '0', caption: 'Low', level: 1, unit: null });
    expect(uv.notes).toEqual(['Daily maximum 1']);
  });

  it('falls back to the labelled daily UV maximum when the current index is missing', () => {
    const weather = response({
      current: { status: 'available', data: { ...current, uvIndex: null }, freshness },
    });
    const uv = find(measurements(weather, { ...today, maximumUvIndex: 8.6 }, english), 'uv');

    expect(uv).toMatchObject({ value: '9', caption: 'Very high', level: 5 });
    expect(uv.notes).toEqual(['Today’s maximum']);
  });

  it('shows visibility with one decimal below ten kilometres', () => {
    expect(find(measurements(response(), today, english), 'visibility').value).toBe('8.3');
    expect(find(measurements(response(), today, hungarian), 'visibility').value).toBe('8,3');
  });

  it('captions the hourly chance bar first, then adds the daily precipitation total', () => {
    const precipitation = find(measurements(response(), today, english), 'precipitation');
    const unreported = find(
      measurements(
        response(),
        { ...today, maximumHourlyPrecipitationProbabilityPercent: null },
        english,
      ),
      'precipitation',
    );

    expect(precipitation.notes).toEqual(['Hourly chance up to 40%', 'Today 1.3 mm']);
    expect(precipitation.chance).toBeCloseTo(0.4);
    expect(unreported.chance).toBeNull();
    expect(unreported.notes).toEqual(['Today 1.3 mm']);
  });

  it('labels air quality with the European AQI scale and its band, not a 0–500 AQI', () => {
    const quality = find(measurements(response(), today, english), 'air-quality');

    expect(quality).toMatchObject({
      value: '47',
      unit: 'European AQI',
      caption: 'Moderate',
      level: 3,
      fraction: 0.47,
    });
    expect(quality.notes).toEqual(['PM2.5 12.3 µg/m³']);
  });

  it('shows sun times in the location time zone with the daylight share', () => {
    const sun = find(measurements(response(), today, english), 'sun');

    expect(sun).toMatchObject({ sunrise: '07:20', sunset: '15:50', value: '07:20–15:50' });
    expect(sun.daylight).toBeCloseTo(0.5);
    expect(sun.notes).toEqual(['50% of daylight passed']);
  });

  it('reports the sun below the horizon outside daylight', () => {
    const evening = { ...english, now: Date.parse('2026-12-09T18:00:00.000Z') };
    const sun = find(measurements(response(), today, evening), 'sun');

    expect(sun.daylight).toBeNull();
    expect(sun.notes).toEqual(['The sun is below the horizon']);
  });

  it('treats missing or inverted sun times as unavailable', () => {
    const polar = find(measurements(response(), { ...today, sunrise: null }, english), 'sun');
    const inverted = find(
      measurements(response(), { ...today, sunset: '2026-12-09T05:00:00.000Z' }, english),
      'sun',
    );

    expect(polar).toMatchObject({ value: null, sunrise: null, sunset: null, notes: [] });
    expect(inverted.value).toBeNull();
  });
});
