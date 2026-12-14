import type { PrecipitationIntensity, WeatherCondition } from '@weather-news/contracts';

import type { NumberReading, TimeReading } from './core/machine-readable';
import type { Measurement } from './weather/details/measurements';
import type { ParticleStyle } from './weather/scene/weather-particles';
import type { WeatherScene } from './weather/scene/weather-scene';
import type { WeatherIcon } from './weather/weather-icon';

/** Hero presentation; null fields are unavailable measurements, never estimated values. */
export interface CurrentWeather {
  readonly location: string;
  readonly date: TimeReading | null;
  readonly time: TimeReading | null;
  readonly temperature: NumberReading | null;
  readonly apparentTemperature: NumberReading | null;
  readonly condition: { readonly text: string; readonly value: WeatherCondition } | null;
  readonly icon: WeatherIcon | null;
  readonly scene: WeatherScene | null;
  readonly particles: ParticleStyle | null;
  readonly intensity: PrecipitationIntensity | null;
  /** Observed night at the location; independent of the application theme. */
  readonly night: boolean;
  readonly twilight: boolean;
  /** Horizontal slant of falling particles from the observed wind, −1 (west) to 1 (east). */
  readonly windDrift: number;
  readonly measurements: readonly Measurement[];
  readonly extremes?: { readonly high: NumberReading; readonly low: NumberReading };
  readonly nameDays?: string;
  readonly holidays?: readonly string[];
}
