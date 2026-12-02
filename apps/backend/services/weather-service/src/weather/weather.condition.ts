import type { WeatherConditionInfo } from '@weather-news/contracts';

/** Maps WMO 4677 weather codes while retaining source diagnostics. */
export function mapWmoWeatherCode(
  code: number | null,
  isDay: boolean | null,
): WeatherConditionInfo {
  let condition: WeatherConditionInfo['condition'];

  switch (code) {
    case 0:
      condition = 'clear';
      break;
    case 1:
    case 2:
      condition = 'partly-cloudy';
      break;
    case 3:
      condition = 'overcast';
      break;
    case 45:
    case 48:
      condition = 'fog';
      break;
    case 51:
    case 53:
    case 55:
      condition = 'drizzle';
      break;
    case 56:
    case 57:
      condition = 'freezing-drizzle';
      break;
    case 61:
    case 63:
    case 65:
      condition = 'rain';
      break;
    case 66:
    case 67:
      condition = 'freezing-rain';
      break;
    case 71:
    case 73:
    case 75:
    case 77:
      condition = 'snow';
      break;
    case 85:
    case 86:
      condition = 'snow-showers';
      break;
    case 80:
    case 81:
    case 82:
      condition = 'rain-showers';
      break;
    case 95:
    case 96:
      condition = 'thunderstorm';
      break;
    case 99:
      condition = 'thunderstorm-hail';
      break;
    default:
      condition = 'unknown';
  }

  return { condition, isDay, providerCode: code };
}
