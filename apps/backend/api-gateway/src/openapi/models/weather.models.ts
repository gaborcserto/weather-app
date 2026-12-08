import { ApiProperty } from '@nestjs/swagger';

import {
  WEATHER_UNIT_PROFILES,
  UNIT_SYSTEMS,
  type WeatherUnitProfile,
  type UnitSystem,
} from '@weather-news/contracts';

import { CoordinatesModel, FreshnessModel } from './common.models';

export class WeatherLocationModel extends CoordinatesModel {
  @ApiProperty() name!: string;
  @ApiProperty() country!: string;
  @ApiProperty({ minLength: 2, maxLength: 2, example: 'HU' }) countryCode!: string;
  @ApiProperty({ example: 'Europe/Budapest' }) timezone!: string;
}

export class WeatherLocationRequestModel extends CoordinatesModel {
  @ApiProperty({ minLength: 1, maxLength: 100 }) name!: string;
  @ApiProperty({ minLength: 1, maxLength: 100 }) country!: string;
  @ApiProperty({ minLength: 2, maxLength: 2, pattern: '^[A-Z]{2}$' }) countryCode!: string;
}

export class WeatherBatchRequestModel {
  @ApiProperty({
    type: () => WeatherLocationRequestModel,
    isArray: true,
    minItems: 1,
    maxItems: 10,
  })
  locations!: WeatherLocationRequestModel[];
  @ApiProperty({ enum: UNIT_SYSTEMS, default: 'metric', required: false })
  unitSystem?: UnitSystem;
}

export class WeatherUnitsModel {
  @ApiProperty({
    enum: [WEATHER_UNIT_PROFILES.metric.temperature, WEATHER_UNIT_PROFILES.imperial.temperature],
  })
  temperature!: WeatherUnitProfile['temperature'];
  @ApiProperty({
    enum: [WEATHER_UNIT_PROFILES.metric.windSpeed, WEATHER_UNIT_PROFILES.imperial.windSpeed],
  })
  windSpeed!: WeatherUnitProfile['windSpeed'];
  @ApiProperty({
    enum: [
      WEATHER_UNIT_PROFILES.metric.precipitation,
      WEATHER_UNIT_PROFILES.imperial.precipitation,
    ],
  })
  precipitation!: WeatherUnitProfile['precipitation'];
  @ApiProperty({
    enum: [WEATHER_UNIT_PROFILES.metric.pressure, WEATHER_UNIT_PROFILES.imperial.pressure],
  })
  pressure!: WeatherUnitProfile['pressure'];
  @ApiProperty({
    enum: [WEATHER_UNIT_PROFILES.metric.visibility, WEATHER_UNIT_PROFILES.imperial.visibility],
  })
  visibility!: WeatherUnitProfile['visibility'];
  @ApiProperty({ enum: [WEATHER_UNIT_PROFILES.metric.percentage] })
  percentage!: WeatherUnitProfile['percentage'];
  @ApiProperty({ enum: [WEATHER_UNIT_PROFILES.metric.windDirection] })
  windDirection!: WeatherUnitProfile['windDirection'];
  @ApiProperty({ enum: [WEATHER_UNIT_PROFILES.metric.uvIndex] })
  uvIndex!: WeatherUnitProfile['uvIndex'];
}

export class WeatherConditionModel {
  @ApiProperty({
    enum: [
      'clear',
      'partly-cloudy',
      'overcast',
      'fog',
      'drizzle',
      'freezing-drizzle',
      'rain',
      'freezing-rain',
      'snow',
      'snow-showers',
      'rain-showers',
      'thunderstorm',
      'thunderstorm-hail',
      'unknown',
    ],
  })
  condition!: string;
  @ApiProperty({ type: Boolean, nullable: true }) isDay!: boolean | null;
}

export class CurrentWeatherModel {
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Temperature in the selected temperature unit.',
  })
  temperature!: number | null;
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Apparent temperature in the selected temperature unit.',
  })
  apparentTemperature!: number | null;
  @ApiProperty({ type: Number, nullable: true, description: 'Relative humidity as a percentage.' })
  relativeHumidityPercent!: number | null;
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Dew point in the selected temperature unit.',
  })
  dewPoint!: number | null;
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Mean sea-level pressure in the selected pressure unit.',
  })
  pressure!: number | null;
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Wind speed in the selected wind speed unit.',
  })
  windSpeed!: number | null;
  @ApiProperty({ type: Number, nullable: true, description: 'Wind direction in degrees.' })
  windDirectionDegrees!: number | null;
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Wind gust in the selected wind speed unit.',
  })
  windGust!: number | null;
  @ApiProperty({ type: Number, nullable: true, description: 'Cloud cover as a percentage.' })
  cloudCoverPercent!: number | null;
  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Precipitation accumulated during the interval ending at observedAt, in the selected precipitation unit.',
  })
  precipitation!: number | null;
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Duration of the precipitation accumulation in seconds.',
  })
  precipitationIntervalSeconds!: number | null;
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Visibility in the selected visibility unit.',
  })
  visibility!: number | null;
  @ApiProperty({ type: () => WeatherConditionModel }) weather!: WeatherConditionModel;
  @ApiProperty({ format: 'date-time', description: 'UTC time when the observation was made.' })
  observedAt!: string;
}

export class DailyForecastModel {
  @ApiProperty({
    format: 'date',
    description: 'Location-local calendar date labeling the forecast interval.',
  })
  date!: string;
  @ApiProperty({
    format: 'date-time',
    description: 'Inclusive UTC start of the daily aggregation interval.',
  })
  aggregationStart!: string;
  @ApiProperty({
    format: 'date-time',
    description: 'Exclusive UTC end of the daily aggregation interval.',
  })
  aggregationEnd!: string;
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Minimum temperature in the selected temperature unit.',
  })
  minimumTemperature!: number | null;
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Maximum temperature in the selected temperature unit.',
  })
  maximumTemperature!: number | null;
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Total precipitation for the forecast day in the selected precipitation unit.',
  })
  precipitation!: number | null;
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Maximum hourly precipitation probability as a percentage.',
  })
  maximumHourlyPrecipitationProbabilityPercent!: number | null;
  @ApiProperty({ type: () => WeatherConditionModel }) weather!: WeatherConditionModel;
  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'UTC sunrise instant.',
  })
  sunrise!: string | null;
  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'UTC sunset instant.',
  })
  sunset!: string | null;
  @ApiProperty({ type: Number, nullable: true, description: 'Daily maximum UV index.' })
  maximumUvIndex!: number | null;
}

export class AvailableCurrentModel {
  @ApiProperty({ enum: ['available'] }) status!: 'available';
  @ApiProperty({ type: () => CurrentWeatherModel }) data!: CurrentWeatherModel;
  @ApiProperty({ type: () => FreshnessModel }) freshness!: FreshnessModel;
}

export class UnavailableWeatherModel {
  @ApiProperty({ enum: ['unavailable'] }) status!: 'unavailable';
  @ApiProperty({
    enum: [
      'NO_DATA',
      'PROVIDER_UNAVAILABLE',
      'PROVIDER_TIMEOUT',
      'PROVIDER_INVALID_RESPONSE',
      'INTERNAL_ERROR',
    ],
  })
  reason!: string;
}

export class AvailableForecastModel {
  @ApiProperty({ enum: ['available'] }) status!: 'available';
  @ApiProperty({ type: () => DailyForecastModel, isArray: true, maxItems: 14 })
  data!: DailyForecastModel[];
  @ApiProperty({ type: () => FreshnessModel }) freshness!: FreshnessModel;
}

export class WeatherResponseModel {
  @ApiProperty({ enum: UNIT_SYSTEMS }) unitSystem!: UnitSystem;
  @ApiProperty({ type: () => WeatherUnitsModel }) units!: WeatherUnitsModel;
  @ApiProperty({ type: () => WeatherLocationModel }) location!: WeatherLocationModel;
  @ApiProperty({
    oneOf: [
      { $ref: '#/components/schemas/AvailableCurrentModel' },
      { $ref: '#/components/schemas/UnavailableWeatherModel' },
    ],
    discriminator: {
      propertyName: 'status',
      mapping: {
        available: '#/components/schemas/AvailableCurrentModel',
        unavailable: '#/components/schemas/UnavailableWeatherModel',
      },
    },
  })
  current!: AvailableCurrentModel | UnavailableWeatherModel;
  @ApiProperty({
    oneOf: [
      { $ref: '#/components/schemas/AvailableForecastModel' },
      { $ref: '#/components/schemas/UnavailableWeatherModel' },
    ],
    discriminator: {
      propertyName: 'status',
      mapping: {
        available: '#/components/schemas/AvailableForecastModel',
        unavailable: '#/components/schemas/UnavailableWeatherModel',
      },
    },
  })
  forecast!: AvailableForecastModel | UnavailableWeatherModel;
}

export class CurrentWeatherSummaryModel {
  @ApiProperty({ enum: UNIT_SYSTEMS }) unitSystem!: UnitSystem;
  @ApiProperty({ type: () => WeatherUnitsModel }) units!: WeatherUnitsModel;
  @ApiProperty({ type: () => WeatherLocationModel }) location!: WeatherLocationModel;
  @ApiProperty({ type: Number, nullable: true }) temperature!: number | null;
  @ApiProperty({ type: () => WeatherConditionModel }) weather!: WeatherConditionModel;
  @ApiProperty({ format: 'date-time', description: 'UTC time when the observation was made.' })
  observedAt!: string;
  @ApiProperty({ type: () => FreshnessModel }) freshness!: FreshnessModel;
}

export class AvailableBatchItemModel {
  @ApiProperty({ enum: ['available'] }) status!: 'available';
  @ApiProperty({ type: () => CurrentWeatherSummaryModel }) data!: CurrentWeatherSummaryModel;
}

export class UnavailableBatchItemModel {
  @ApiProperty({ enum: ['unavailable'] }) status!: 'unavailable';
  @ApiProperty({
    enum: [
      'NO_DATA',
      'PROVIDER_UNAVAILABLE',
      'PROVIDER_TIMEOUT',
      'PROVIDER_INVALID_RESPONSE',
      'INTERNAL_ERROR',
    ],
  })
  reason!: string;
}

export class WeatherBatchResponseModel {
  @ApiProperty({
    type: 'array',
    maxItems: 10,
    items: {
      oneOf: [
        { $ref: '#/components/schemas/AvailableBatchItemModel' },
        { $ref: '#/components/schemas/UnavailableBatchItemModel' },
      ],
      discriminator: {
        propertyName: 'status',
        mapping: {
          available: '#/components/schemas/AvailableBatchItemModel',
          unavailable: '#/components/schemas/UnavailableBatchItemModel',
        },
      },
    },
  })
  results!: (AvailableBatchItemModel | UnavailableBatchItemModel)[];
}
