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

// The key names the fact independent of language and value, so a rendered note keeps its identity
// when either changes.
export interface MeasurementNote {
  readonly key: string;
  readonly text: string;
}

interface MeasurementBase {
  readonly label: string;
  readonly icon: MeasurementIcon;
  // Null shows the card as unavailable.
  readonly value: string | null;
  readonly machineValue: string | null;
  readonly unit: string | null;
  readonly caption: string | null;
  readonly notes: readonly MeasurementNote[];
  readonly notesTitle: string | null;
  readonly step: GaugeStep | null;
}

export interface SolarEndpoint {
  readonly name: string;
  readonly time: TimeReading | null;
}

// The arc position is the elapsed share of the period, not the sun's or moon's altitude.
export interface SolarView {
  readonly phase: 'day' | 'night';
  readonly polar: boolean;
  readonly progress: number | null;
  readonly endpoints: readonly [start: SolarEndpoint, end: SolarEndpoint] | null;
  readonly summary: string | null;
  readonly description: string | null;
}

// Null when the measurement is missing; nothing is estimated.
export type Measurement =
  | (MeasurementBase & {
      readonly kind: 'humidity' | 'cloud-cover';
      readonly fraction: number | null;
    })
  | (MeasurementBase & { readonly kind: 'wind'; readonly directionDegrees: number | null })
  | (MeasurementBase & {
      readonly kind: 'pressure';
      // Drawn only when there is no recent history.
      readonly fraction: number | null;
      readonly history: readonly PressurePoint[];
    })
  | (MeasurementBase & { readonly kind: 'uv' | 'air-quality'; readonly fraction: number | null })
  | (MeasurementBase & {
      readonly kind: 'precipitation';
      readonly chance: number | null;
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

// The frontend always requests metric and converts only temperatures.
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

// Without a current history the card keeps the plain dial and states no tendency.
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

// Today's maximum leads only when the current value is missing.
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

// The current amount and today's forecast describe different periods and are never reconciled.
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
  const notes =
    total === null
      ? []
      : [
          {
            key: 'total',
            text: formatMessage(text.precipitationToday, {
              value: `${formatNumber(total, language, 1)} ${UNITS.precipitation}`,
            }),
          },
        ];
  const formattedChance = chance === null ? null : formatPercent(chance, language);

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
      chance === null || formattedChance === null
        ? null
        : { text: formattedChance, value: machineNumber(chance) },
    chanceDescription:
      formattedChance === null
        ? null
        : formatMessage(text.precipitationHourlyChance, { value: formattedChance }),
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

// Outside the polar regions a date without valid events makes the card unavailable.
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
