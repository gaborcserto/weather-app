import type {
  AirQuality,
  CurrentWeather as CurrentMeasurements,
  DailyForecast,
  WeatherResponse,
} from '@weather-news/contracts';

import { formatLocalTime } from '../../core/clock';
import type { MessageKey, Messages } from '../../i18n/messages.en';
import { formatMessage, type Language } from '../../language.service';
import { formatTemperature, type TemperatureUnit } from '../temperature';
import {
  AIR_QUALITY_GAUGE_MAXIMUM,
  airQualityCategory,
  compassPoint,
  PRESSURE_SCALE,
  type RiskLevel,
  scaleFraction,
  UV_GAUGE_MAXIMUM,
  uvCategory,
} from './measurement-scales';

export type MeasurementIcon =
  | 'lucideDroplets'
  | 'lucideWind'
  | 'lucideGauge'
  | 'lucideSun'
  | 'lucideEye'
  | 'lucideCloudRain'
  | 'lucideLeaf'
  | 'lucideCloud'
  | 'lucideSunrise';

interface MeasurementBase {
  readonly label: string;
  readonly icon: MeasurementIcon;
  /** Localized number without its unit; null shows the card as unavailable. */
  readonly value: string | null;
  readonly unit: string | null;
  /** Short qualifier next to the value, such as a category or the accumulation period. */
  readonly caption: string | null;
  readonly notes: readonly string[];
  readonly level: RiskLevel | null;
}

/**
 * One measurement card. Visualization fields hold real measurements on documented scales and are
 * null when the measurement is missing; nothing is estimated.
 */
export type Measurement =
  | (MeasurementBase & {
      readonly kind: 'humidity' | 'cloud-cover';
      readonly fraction: number | null;
    })
  | (MeasurementBase & { readonly kind: 'wind'; readonly directionDegrees: number | null })
  | (MeasurementBase & {
      readonly kind: 'pressure';
      readonly fraction: number | null;
      /** Localized words for the gauge's low and high ends. */
      readonly scaleLabels: readonly [low: string, high: string];
    })
  | (MeasurementBase & { readonly kind: 'uv' | 'air-quality'; readonly fraction: number | null })
  | (MeasurementBase & { readonly kind: 'visibility' })
  | (MeasurementBase & {
      readonly kind: 'precipitation';
      /** Today's highest hourly probability as a fraction, or null when it is not reported. */
      readonly chance: number | null;
    })
  | (MeasurementBase & {
      readonly kind: 'sun';
      readonly sunrise: string | null;
      readonly sunset: string | null;
      /** Elapsed share of today's daylight; null at night or without sun times. */
      readonly daylight: number | null;
    });

export interface MeasurementContext {
  readonly now: number;
  readonly unit: TemperatureUnit;
  readonly language: Language;
  readonly text: Messages;
}

const COMPASS_NAMES = {
  N: 'compassNameN',
  NE: 'compassNameNE',
  E: 'compassNameE',
  SE: 'compassNameSE',
  S: 'compassNameS',
  SW: 'compassNameSW',
  W: 'compassNameW',
  NW: 'compassNameNW',
} as const satisfies Record<string, MessageKey>;

/** Metric units; the frontend always requests metric and converts only temperatures. */
const UNITS = { speed: 'km/h', pressure: 'hPa', distance: 'km', precipitation: 'mm' } as const;
const CONCENTRATION_UNIT = 'µg/m³';

function formatNumber(value: number, language: Language, digits = 0): string {
  return new Intl.NumberFormat(language, { maximumFractionDigits: digits }).format(value);
}

function formatPercent(value: number, language: Language): string {
  return new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 0 }).format(
    value / 100,
  );
}

function card(
  label: string,
  icon: MeasurementIcon,
  parts: Partial<Omit<MeasurementBase, 'label' | 'icon'>> = {},
): MeasurementBase {
  return {
    label,
    icon,
    value: null,
    unit: null,
    caption: null,
    notes: [],
    level: null,
    ...parts,
  };
}

function humidity(current: CurrentMeasurements | null, context: MeasurementContext): Measurement {
  const { language, text, unit } = context;
  const percent = current?.relativeHumidityPercent ?? null;
  const dewPoint = formatTemperature(current?.dewPoint ?? null, unit, language);

  return {
    ...card(text.humidity, 'lucideDroplets', {
      value: percent === null ? null : formatNumber(percent, language),
      unit: '%',
      notes: dewPoint ? [formatMessage(text.dewPoint, { value: dewPoint })] : [],
    }),
    kind: 'humidity',
    fraction: percent === null ? null : scaleFraction(percent, 0, 100),
  };
}

function wind(current: CurrentMeasurements | null, context: MeasurementContext): Measurement {
  const { language, text } = context;
  const speed = current?.windSpeed ?? null;
  const gust = current?.windGust ?? null;
  const degrees = current?.windDirectionDegrees ?? null;
  const name = degrees === null ? null : COMPASS_NAMES[compassPoint(degrees)];
  const notes = [
    ...(gust === null
      ? []
      : [
          formatMessage(text.windGusts, {
            value: `${formatNumber(gust, language)} ${UNITS.speed}`,
          }),
        ]),
    ...(name === null || degrees === null
      ? []
      : [formatMessage(text.windSummary, { direction: text[name], degrees: Math.round(degrees) })]),
  ];

  return {
    ...card(text.wind, 'lucideWind', {
      value: speed === null ? null : formatNumber(speed, language),
      unit: UNITS.speed,
      notes,
    }),
    kind: 'wind',
    directionDegrees: degrees,
  };
}

function pressure(current: CurrentMeasurements | null, context: MeasurementContext): Measurement {
  const { language, text } = context;
  const value = current?.pressure ?? null;

  return {
    ...card(text.pressure, 'lucideGauge', {
      value: value === null ? null : formatNumber(value, language),
      unit: UNITS.pressure,
    }),
    kind: 'pressure',
    fraction: value === null ? null : scaleFraction(value, PRESSURE_SCALE.low, PRESSURE_SCALE.high),
    scaleLabels: [text.pressureLow, text.pressureHigh],
  };
}

/** Current UV index with today's maximum as context; the maximum leads only when current is missing. */
function uv(
  current: CurrentMeasurements | null,
  day: DailyForecast | null,
  context: MeasurementContext,
): Measurement {
  const { language, text } = context;
  const maximum = day?.maximumUvIndex ?? null;
  const index = current?.uvIndex ?? maximum;
  const category = index === null ? null : uvCategory(index);
  const showsMaximum = current?.uvIndex == null && maximum !== null;
  const notes = showsMaximum
    ? [text.uvTodayMaximum]
    : maximum === null
      ? []
      : [formatMessage(text.uvDailyMaximum, { value: formatNumber(maximum, language) })];

  return {
    ...card(text.uvIndex, 'lucideSun', {
      value: index === null ? null : formatNumber(index, language),
      caption: category ? text[category.label] : null,
      level: category?.level ?? null,
      notes,
    }),
    kind: 'uv',
    fraction: index === null ? null : scaleFraction(index, 0, UV_GAUGE_MAXIMUM),
  };
}

function visibility(current: CurrentMeasurements | null, context: MeasurementContext): Measurement {
  const { language, text } = context;
  const distance = current?.visibility ?? null;

  return {
    ...card(text.visibility, 'lucideEye', {
      value: distance === null ? null : formatNumber(distance, language, distance < 10 ? 1 : 0),
      unit: UNITS.distance,
    }),
    kind: 'visibility',
  };
}

/**
 * The current accumulation leads. Today's hourly chance follows first, as the caption of its bar,
 * then today's total.
 */
function precipitation(
  current: CurrentMeasurements | null,
  day: DailyForecast | null,
  context: MeasurementContext,
): Measurement {
  const { language, text } = context;
  const amount = current?.precipitation ?? null;
  const interval = current?.precipitationIntervalSeconds ?? null;
  const total = day?.precipitation ?? null;
  const chance = day?.maximumHourlyPrecipitationProbabilityPercent ?? null;
  const notes = [
    ...(chance === null
      ? []
      : [
          formatMessage(text.precipitationHourlyChance, { value: formatPercent(chance, language) }),
        ]),
    ...(total === null
      ? []
      : [
          formatMessage(text.precipitationToday, {
            value: `${formatNumber(total, language, 1)} ${UNITS.precipitation}`,
          }),
        ]),
  ];

  return {
    ...card(text.precipitation, 'lucideCloudRain', {
      value: amount === null ? null : formatNumber(amount, language, 1),
      unit: UNITS.precipitation,
      caption:
        amount === null || interval === null
          ? null
          : formatMessage(text.precipitationLast, { minutes: Math.round(interval / 60) }),
      notes,
    }),
    kind: 'precipitation',
    chance: chance === null ? null : scaleFraction(chance, 0, 100),
  };
}

function airQuality(quality: AirQuality | null, context: MeasurementContext): Measurement {
  const { language, text } = context;
  const index = quality?.europeanAqi ?? null;
  const category = index === null ? null : airQualityCategory(index);
  const pollutants = [
    ['PM2.5', quality?.pm2_5 ?? null],
    ['PM10', quality?.pm10 ?? null],
  ] as const;

  return {
    ...card(text.airQuality, 'lucideLeaf', {
      value: index === null ? null : formatNumber(index, language),
      unit: text.airQualityScale,
      caption: category ? text[category.label] : null,
      level: category?.level ?? null,
      notes: pollutants.flatMap(([name, value]) =>
        value === null ? [] : [`${name} ${formatNumber(value, language, 1)} ${CONCENTRATION_UNIT}`],
      ),
    }),
    kind: 'air-quality',
    fraction: index === null ? null : scaleFraction(index, 0, AIR_QUALITY_GAUGE_MAXIMUM),
  };
}

function cloudCover(current: CurrentMeasurements | null, context: MeasurementContext): Measurement {
  const { language, text } = context;
  const percent = current?.cloudCoverPercent ?? null;

  return {
    ...card(text.cloudCover, 'lucideCloud', {
      value: percent === null ? null : formatNumber(percent, language),
      unit: '%',
    }),
    kind: 'cloud-cover',
    fraction: percent === null ? null : scaleFraction(percent, 0, 100),
  };
}

/** Today's sun times in the location's zone; polar days or nights without times are unavailable. */
function sun(
  day: DailyForecast | null,
  timeZone: string,
  context: MeasurementContext,
): Measurement {
  const { language, text, now } = context;
  const rise = day?.sunrise ? Date.parse(day.sunrise) : null;
  const set = day?.sunset ? Date.parse(day.sunset) : null;
  const known = rise !== null && set !== null && set > rise;
  const daylight = known && now >= rise && now <= set ? (now - rise) / (set - rise) : null;
  const sunrise = known ? formatLocalTime(rise, timeZone, language) : null;
  const sunset = known ? formatLocalTime(set, timeZone, language) : null;
  const status =
    daylight === null
      ? text.sunDown
      : formatMessage(text.daylightPassed, { value: formatPercent(daylight * 100, language) });

  return {
    ...card(text.sunTimes, 'lucideSunrise', {
      value: sunrise && sunset ? `${sunrise}–${sunset}` : null,
      notes: sunrise && sunset ? [status] : [],
    }),
    kind: 'sun',
    sunrise,
    sunset,
    daylight,
  };
}

/**
 * The nine measurement cards in display order. Every card is always present so the grid keeps its
 * shape; a missing measurement renders as unavailable, never as zero.
 */
export function measurements(
  weather: WeatherResponse,
  day: DailyForecast | null,
  context: MeasurementContext,
): Measurement[] {
  const current = weather.current.status === 'available' ? weather.current.data : null;
  const quality = weather.airQuality.status === 'available' ? weather.airQuality.data : null;

  return [
    humidity(current, context),
    wind(current, context),
    pressure(current, context),
    uv(current, day, context),
    visibility(current, context),
    precipitation(current, day, context),
    airQuality(quality, context),
    cloudCover(current, context),
    sun(day, weather.location.timezone, context),
  ];
}
