import type { CurrentWeatherSummary, WeatherResponse } from '@weather-news/contracts';

export function summarizeCurrentWeather(
  weather: Pick<WeatherResponse, 'unitSystem' | 'units' | 'location' | 'current'>,
): CurrentWeatherSummary {
  if (weather.current.status === 'unavailable') {
    throw new Error('Current weather unavailable');
  }

  return {
    unitSystem: weather.unitSystem,
    units: weather.units,
    location: weather.location,
    temperature: weather.current.data.temperature,
    weather: weather.current.data.weather,
    observedAt: weather.current.data.observedAt,
    freshness: weather.current.freshness,
  };
}
