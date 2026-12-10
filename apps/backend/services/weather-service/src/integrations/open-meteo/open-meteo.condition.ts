import type {
  PrecipitationIntensity,
  WeatherCondition,
  WeatherConditionInfo,
} from '@weather-news/contracts';

type CodeMapping = readonly [WeatherCondition, PrecipitationIntensity | null];

/**
 * WMO 4677 codes used by Open-Meteo. Intensity follows the code's own grading (slight, moderate,
 * heavy or violent); freezing codes grade only light and heavy, and thunderstorms, snow grains and
 * fog are not graded.
 */
const WMO_CODES: ReadonlyMap<number, CodeMapping> = new Map<number, CodeMapping>([
  [0, ['clear', null]],
  [1, ['partly-cloudy', null]],
  [2, ['partly-cloudy', null]],
  [3, ['overcast', null]],
  [45, ['fog', null]],
  [48, ['fog', null]],
  [51, ['drizzle', 'light']],
  [53, ['drizzle', 'moderate']],
  [55, ['drizzle', 'heavy']],
  [56, ['freezing-drizzle', 'light']],
  [57, ['freezing-drizzle', 'heavy']],
  [61, ['rain', 'light']],
  [63, ['rain', 'moderate']],
  [65, ['rain', 'heavy']],
  [66, ['freezing-rain', 'light']],
  [67, ['freezing-rain', 'heavy']],
  [71, ['snow', 'light']],
  [73, ['snow', 'moderate']],
  [75, ['snow', 'heavy']],
  [77, ['snow', null]],
  [80, ['rain-showers', 'light']],
  [81, ['rain-showers', 'moderate']],
  [82, ['rain-showers', 'heavy']],
  [85, ['snow-showers', 'light']],
  [86, ['snow-showers', 'heavy']],
  [95, ['thunderstorm', null]],
  // Slight hail (96) keeps the established thunderstorm mapping; heavy hail (99) is distinct.
  [96, ['thunderstorm', null]],
  [99, ['thunderstorm-hail', null]],
]);

/** Maps WMO 4677 weather codes to application-owned conditions. */
export function mapWmoWeatherCode(
  code: number | null,
  isDay: boolean | null,
): WeatherConditionInfo {
  const [condition, intensity] = (code === null ? undefined : WMO_CODES.get(code)) ?? [
    'unknown',
    null,
  ];

  return { condition, intensity, isDay };
}
