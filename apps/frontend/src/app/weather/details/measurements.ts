import type {
  AirQuality,
  CurrentWeather as CurrentMeasurements,
  DailyForecast,
  WeatherResponse,
} from '@weather-news/contracts';

import { localDate, localTimeReading } from '../../core/clock';
import { machineNumber, type NumberReading, type TimeReading } from '../../core/machine-readable';
import type { MessageKey, Messages } from '../../i18n/messages.en';
import { formatMessage, type Language } from '../../language.service';
import { formatTemperature, type TemperatureUnit } from '../temperature';
import {
  AIR_QUALITY_GAUGE_MAXIMUM,
  airQualityCategory,
  cloudCoverLabel,
  compassPoint,
  type GaugeStep,
  PRESSURE_SCALE,
  scaleFraction,
  UV_GAUGE_MAXIMUM,
  uvCategory,
} from './measurement-scales';
import {
  type PressurePoint,
  type PressureTendency,
  pressureTrend,
  recentPressure,
} from './pressure-trend';
import { type SolarPeriod, solarPeriod } from './solar-period';

export type MeasurementIcon =
  | 'lucideDroplets'
  | 'lucideWind'
  | 'lucideGauge'
  | 'lucideSun'
  | 'lucideCloudRain'
  | 'lucideLeaf'
  | 'lucideCloud'
  | 'lucideSunrise';

/**
 * One supporting line on a card. The key names the fact it states, independent of language and
 * value, so a rendered note keeps its identity when either changes.
 */
export interface MeasurementNote {
  readonly key: string;
  readonly text: string;
}

interface MeasurementBase {
  readonly label: string;
  readonly icon: MeasurementIcon;
  /** Localized number without its unit; null shows the card as unavailable. */
  readonly value: string | null;
  /** The same number unlocalized, for its `data` element; null when unavailable or not numeric. */
  readonly machineValue: string | null;
  readonly unit: string | null;
  /** Short qualifier next to the value, such as a category or the accumulation period. */
  readonly caption: string | null;
  readonly notes: readonly MeasurementNote[];
  /** Short heading that names what the notes describe, such as the forecast they come from. */
  readonly notesTitle: string | null;
  /** Category step on the shared UV and air quality gauge colour scale; null for other cards. */
  readonly step: GaugeStep | null;
}

/** One end of the sun-path arc: the event's name and its local time, when reported. */
export interface SolarEndpoint {
  readonly name: string;
  readonly time: TimeReading | null;
}

/**
 * The sunrise and sunset card's view of the current daylight or night period. The icon's place
 * on the arc is the elapsed share of that period, not the sun's or the moon's altitude.
 */
export interface SolarView {
  readonly phase: 'day' | 'night';
  readonly polar: boolean;
  /** Elapsed share of the period, or null when an endpoint is unknown or the period is polar. */
  readonly progress: number | null;
  /** Arc ends: sunrise and sunset by day, the preceding sunset and next sunrise by night. */
  readonly endpoints: readonly [start: SolarEndpoint, end: SolarEndpoint] | null;
  /** Period length or, before a sunrise with an unknown start, the time until sunrise. */
  readonly summary: string | null;
  /** The elapsed share in words, or the polar state; null when progress is unknown. */
  readonly description: string | null;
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
      /** Position on the typical sea-level range, drawn only when there is no recent history. */
      readonly fraction: number | null;
      /** Recent hourly values for the sparkline, oldest first; empty when none are current. */
      readonly history: readonly PressurePoint[];
    })
  | (MeasurementBase & { readonly kind: 'uv' | 'air-quality'; readonly fraction: number | null })
  | (MeasurementBase & {
      readonly kind: 'precipitation';
      /** Today's highest hourly probability as a fraction, or null when it is not reported. */
      readonly chance: number | null;
      /** The same probability as a percentage for the indicator, or null when it is not reported. */
      readonly chancePercent: NumberReading | null;
      readonly chanceDescription: string | null;
    })
  | (MeasurementBase & { readonly kind: 'sun'; readonly solar: SolarView | null });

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
const UNITS = { speed: 'km/h', pressure: 'hPa', precipitation: 'mm' } as const;
const CONCENTRATION_UNIT = 'µg/m³';

const TENDENCY_LABELS = {
  rising: 'pressureRising',
  stable: 'pressureStable',
  falling: 'pressureFalling',
} as const satisfies Record<PressureTendency, MessageKey>;

function formatNumber(value: number, language: Language, digits = 0): string {
  return new Intl.NumberFormat(language, { maximumFractionDigits: digits }).format(value);
}

/** A change with its sign, such as "+1.2" or "−3"; no change is plain zero. */
function formatChange(value: number, language: Language): string {
  return new Intl.NumberFormat(language, {
    maximumFractionDigits: 1,
    signDisplay: 'exceptZero',
  }).format(value);
}

function formatPercent(value: number, language: Language): string {
  return new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 0 }).format(
    value / 100,
  );
}

/** A card's localized number and its machine-readable form, both null when it is missing. */
function numeric(
  value: number | null,
  language: Language,
  digits = 0,
): Pick<MeasurementBase, 'value' | 'machineValue'> {
  return value === null
    ? { value: null, machineValue: null }
    : { value: formatNumber(value, language, digits), machineValue: machineNumber(value, digits) };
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
    machineValue: null,
    unit: null,
    caption: null,
    notes: [],
    notesTitle: null,
    step: null,
    ...parts,
  };
}

function humidity(current: CurrentMeasurements | null, context: MeasurementContext): Measurement {
  const { language, text, unit } = context;
  const percent = current?.relativeHumidityPercent ?? null;
  const dewPoint = formatTemperature(current?.dewPoint ?? null, unit, language);

  return {
    ...card(text.humidity, 'lucideDroplets', {
      ...numeric(percent, language),
      unit: '%',
      notes: dewPoint
        ? [{ key: 'dew-point', text: formatMessage(text.dewPoint, { value: dewPoint }) }]
        : [],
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
          {
            key: 'gusts',
            text: formatMessage(text.windGusts, {
              value: `${formatNumber(gust, language)} ${UNITS.speed}`,
            }),
          },
        ]),
    ...(name === null || degrees === null
      ? []
      : [
          {
            key: 'direction',
            text: formatMessage(text.windSummary, {
              direction: text[name],
              degrees: Math.round(degrees),
            }),
          },
        ]),
  ];

  return {
    ...card(text.wind, 'lucideWind', {
      ...numeric(speed, language),
      unit: UNITS.speed,
      notes,
    }),
    kind: 'wind',
    directionDegrees: degrees,
  };
}

/**
 * Current pressure with its three-hour tendency and recent history. Without a current history the
 * card keeps the plain dial and states no tendency; nothing is estimated.
 */
function pressure(current: CurrentMeasurements | null, context: MeasurementContext): Measurement {
  const { language, text } = context;
  const value = current?.pressure ?? null;
  const history = current?.pressureHistory ?? [];
  const trend = current ? pressureTrend(history, current.observedAt) : null;

  return {
    ...card(text.pressure, 'lucideGauge', {
      ...numeric(value, language),
      unit: UNITS.pressure,
      caption: trend ? text[TENDENCY_LABELS[trend.tendency]] : null,
      notes: trend
        ? [
            {
              key: 'change',
              text: formatMessage(text.pressureChange, {
                change: formatChange(trend.change, language),
              }),
            },
          ]
        : [],
    }),
    kind: 'pressure',
    fraction: value === null ? null : scaleFraction(value, PRESSURE_SCALE.low, PRESSURE_SCALE.high),
    history: current ? recentPressure(history, current.observedAt) : [],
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
    ? [{ key: 'maximum', text: text.uvTodayMaximum }]
    : maximum === null
      ? []
      : [
          {
            key: 'maximum',
            text: formatMessage(text.uvDailyMaximum, { value: formatNumber(maximum, language) }),
          },
        ];

  return {
    ...card(text.uvIndex, 'lucideSun', {
      ...numeric(index, language),
      caption: category ? text[category.label] : null,
      step: category?.step ?? null,
      notes,
    }),
    kind: 'uv',
    fraction: index === null ? null : scaleFraction(index, 0, UV_GAUGE_MAXIMUM),
  };
}

/**
 * The current accumulation leads with its period. Today's forecast follows under its own title:
 * the highest hourly probability in the indicator and the forecast total. The
 * amount and the forecast describe different periods and are never reconciled with each other.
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
    ...(total === null
      ? []
      : [
          {
            key: 'total',
            text: formatMessage(text.precipitationToday, {
              value: `${formatNumber(total, language, 1)} ${UNITS.precipitation}`,
            }),
          },
        ]),
  ];

  return {
    ...card(text.precipitation, 'lucideCloudRain', {
      ...numeric(amount, language, 1),
      unit: UNITS.precipitation,
      caption:
        amount === null || interval === null
          ? null
          : formatMessage(text.precipitationLast, { minutes: Math.round(interval / 60) }),
      notes,
      notesTitle: notes.length || chance !== null ? text.precipitationForecastToday : null,
    }),
    kind: 'precipitation',
    chance: chance === null ? null : scaleFraction(chance, 0, 100),
    chancePercent:
      chance === null
        ? null
        : { text: formatPercent(chance, language), value: machineNumber(chance) },
    chanceDescription:
      chance === null
        ? null
        : formatMessage(text.precipitationHourlyChance, { value: formatPercent(chance, language) }),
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
      ...numeric(index, language),
      unit: text.airQualityScale,
      caption: category ? text[category.label] : null,
      step: category?.step ?? null,
      notes: pollutants.flatMap(([name, value]) =>
        value === null
          ? []
          : [
              {
                key: name,
                text: `${name} ${formatNumber(value, language, 1)} ${CONCENTRATION_UNIT}`,
              },
            ],
      ),
    }),
    kind: 'air-quality',
    fraction: index === null ? null : scaleFraction(index, 0, AIR_QUALITY_GAUGE_MAXIMUM),
  };
}

function cloudCover(current: CurrentMeasurements | null, context: MeasurementContext): Measurement {
  const { language, text } = context;
  const percent = current?.cloudCoverPercent ?? null;
  const label = percent === null ? null : cloudCoverLabel(percent);

  return {
    ...card(text.cloudCover, 'lucideCloud', {
      ...numeric(label === null ? null : percent, language),
      unit: '%',
      caption: label === null ? null : text[label],
    }),
    kind: 'cloud-cover',
    fraction: percent === null || label === null ? null : scaleFraction(percent, 0, 100),
  };
}

function formatDuration(milliseconds: number, text: Messages): string {
  const totalMinutes = Math.round(milliseconds / 60_000);

  return formatMessage(text.durationHoursMinutes, {
    hours: Math.floor(totalMinutes / 60),
    minutes: totalMinutes % 60,
  });
}

/** The arc ends for a period; unreported events keep their name with no time. */
function solarEndpoints(
  period: Extract<SolarPeriod, { polar: false }>,
  timeZone: string,
  context: MeasurementContext,
): readonly [SolarEndpoint, SolarEndpoint] {
  const { language, text } = context;
  const time = (instant: number | null) =>
    instant === null ? null : localTimeReading(instant, timeZone, language);
  const [startName, endName] =
    period.phase === 'day' ? [text.sunrise, text.sunset] : [text.sunset, text.sunrise];

  return [
    { name: startName, time: time(period.start) },
    { name: endName, time: time(period.end) },
  ];
}

/**
 * Period length when both ends are reported; before sunrise with an unknown preceding sunset, the
 * exact time remaining until sunrise instead.
 */
function solarSummary(
  period: Extract<SolarPeriod, { polar: false }>,
  context: MeasurementContext,
): string | null {
  const { text, now } = context;
  const { start, end, phase } = period;

  if (start !== null && end !== null) {
    const duration = formatDuration(end - start, text);

    return formatMessage(phase === 'day' ? text.daylightDuration : text.nightDuration, {
      duration,
    });
  }

  return end === null
    ? null
    : formatMessage(text.sunriseIn, { duration: formatDuration(end - now, text) });
}

function solarView(period: SolarPeriod, timeZone: string, context: MeasurementContext): SolarView {
  const { language, text } = context;

  if (period.polar) {
    return {
      phase: period.phase,
      polar: true,
      progress: null,
      endpoints: null,
      summary: null,
      description: period.phase === 'day' ? text.polarDay : text.polarNight,
    };
  }

  const elapsed = period.progress === null ? null : formatPercent(period.progress * 100, language);
  const passed = period.phase === 'day' ? text.daylightPassed : text.nightPassed;

  return {
    phase: period.phase,
    polar: false,
    progress: period.progress,
    endpoints: solarEndpoints(period, timeZone, context),
    summary: solarSummary(period, context),
    description: elapsed === null ? null : formatMessage(passed, { value: elapsed }),
  };
}

/**
 * The daylight or night period around now, in the location's zone. Missing events stay unknown;
 * outside the polar regions a date without valid events makes the card unavailable.
 */
function sun(weather: WeatherResponse, context: MeasurementContext): Measurement {
  const { text, now } = context;
  const timeZone = weather.location.timezone;
  const date = localDate(now, timeZone);
  const period =
    weather.forecast.status === 'available' && date !== null
      ? solarPeriod({
          now,
          date,
          days: weather.forecast.data,
          isDay: weather.current.status === 'available' ? weather.current.data.weather.isDay : null,
          latitude: weather.location.latitude,
        })
      : null;
  const solar = period ? solarView(period, timeZone, context) : null;

  return {
    ...card(text.sunTimes, 'lucideSunrise', {
      // The card draws the period itself; a value only marks it available.
      value: solar ? (solar.summary ?? solar.description ?? text.sunTimes) : null,
    }),
    kind: 'sun',
    solar,
  };
}

/**
 * The eight measurement cards in display order; the double-width sunrise and sunset card closes
 * the grid. Every card is always present so the grid keeps its shape; a missing measurement
 * renders as unavailable, never as zero. Visibility stays in the contract but is not a card.
 */
/** The card order {@link measurements} returns, for placeholders that keep its grid layout. */
export const MEASUREMENT_KINDS: readonly Measurement['kind'][] = [
  'humidity',
  'wind',
  'pressure',
  'precipitation',
  'uv',
  'air-quality',
  'cloud-cover',
  'sun',
];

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
    precipitation(current, day, context),
    uv(current, day, context),
    airQuality(quality, context),
    cloudCover(current, context),
    sun(weather, context),
  ];
}
