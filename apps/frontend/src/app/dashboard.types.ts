import type { PrecipitationIntensity, WeatherCondition } from '@weather-news/contracts';

import type { NumberReading, TimeReading } from './core/machine-readable';
import type { Measurement } from './weather/details/measurements';
import type { ParticleStyle } from './weather/scene/weather-particles';
import type { WeatherScene } from './weather/scene/weather-scene';
import type { WeatherIcon } from './weather/weather-icon';

/** Hero presentation; null fields are unavailable measurements, never estimated values. */
export interface CurrentWeather {
  readonly location: string;
  /** The local date, machine-readable as YYYY-MM-DD. */
  readonly date: TimeReading | null;
  readonly time: TimeReading | null;
  readonly temperature: NumberReading | null;
  readonly apparentTemperature: NumberReading | null;
  /** The observed condition in words, with its contract condition code as the value. */
  readonly condition: { readonly text: string; readonly value: WeatherCondition } | null;
  readonly icon: WeatherIcon | null;
  /** Background scene for the observed condition; null keeps the neutral landscape. */
  readonly scene: WeatherScene | null;
  /** Falling particles for the observed condition; null when dry. */
  readonly particles: ParticleStyle | null;
  /** Reported precipitation intensity, which sets particle density and size. */
  readonly intensity: PrecipitationIntensity | null;
  /** Observed night at the location; independent of the application theme. */
  readonly night: boolean;
  /** Within the dawn or dusk window around today's sunrise or sunset. */
  readonly twilight: boolean;
  /** Horizontal slant of falling particles from the observed wind, −1 (west) to 1 (east). */
  readonly windDrift: number;
  readonly measurements: readonly Measurement[];
  /** Today's maximum and minimum, shown only when both are known. */
  readonly extremes?: { readonly high: NumberReading; readonly low: NumberReading };
  readonly nameDays?: string;
  readonly holidays?: readonly string[];
}
