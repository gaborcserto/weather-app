import { tcpTimeout } from '@weather-news/backend-common';

export const WEATHER_FRESHNESS_MS = 900_000;

export interface OpenMeteoClientOptions {
  baseUrl?: string;
  airQualityBaseUrl?: string;
  timeoutMs?: number;
}

function providerUrl(value: string, env: NodeJS.ProcessEnv): string {
  const url = value.replace(/\/$/, '');

  if (new URL(url).protocol !== 'https:' && env.NODE_ENV !== 'test') {
    throw new Error('Open-Meteo base URL must use HTTPS');
  }

  return url;
}

export function openMeteoConfig(
  options: OpenMeteoClientOptions = {},
  env: NodeJS.ProcessEnv = process.env,
) {
  const baseUrl = providerUrl(
    options.baseUrl ?? env.OPEN_METEO_BASE_URL ?? 'https://api.open-meteo.com/v1/forecast',
    env,
  );
  const airQualityBaseUrl = providerUrl(
    options.airQualityBaseUrl ??
      env.OPEN_METEO_AIR_QUALITY_BASE_URL ??
      'https://air-quality-api.open-meteo.com/v1/air-quality',
    env,
  );
  const timeoutMs =
    options.timeoutMs ??
    (env.OPEN_METEO_TIMEOUT_MS === undefined ? undefined : Number(env.OPEN_METEO_TIMEOUT_MS));

  if (
    timeoutMs !== undefined &&
    (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 30000)
  ) {
    throw new Error('Invalid OPEN_METEO_TIMEOUT_MS');
  }

  return { baseUrl, airQualityBaseUrl, timeoutMs };
}

function integerSetting(
  value: string | undefined,
  fallback: number,
  name: string,
  minimum: number,
): number {
  if (value !== undefined && !/^\d+$/.test(value)) {
    throw new Error(`Invalid ${name}`);
  }

  const parsed = Number(value ?? fallback);

  if (!Number.isSafeInteger(parsed) || parsed < minimum) {
    throw new Error(`Invalid ${name}`);
  }

  return parsed;
}

export function weatherConfig(env: NodeJS.ProcessEnv = process.env) {
  const concurrency = integerSetting(
    env.WEATHER_PROVIDER_CONCURRENCY,
    4,
    'WEATHER_PROVIDER_CONCURRENCY',
    1,
  );
  const pendingLimit = integerSetting(
    env.WEATHER_PROVIDER_PENDING,
    20,
    'WEATHER_PROVIDER_PENDING',
    0,
  );

  const deadlineMs = integerSetting(
    env.WEATHER_PROVIDER_DEADLINE_MS,
    2800,
    'WEATHER_PROVIDER_DEADLINE_MS',
    1,
  );

  if (deadlineMs >= tcpTimeout(env)) {
    throw new Error('Weather deadline must be shorter than gateway timeout');
  }

  const minuteBudget = integerSetting(
    env.WEATHER_PROVIDER_BUDGET_MINUTE,
    60,
    'WEATHER_PROVIDER_BUDGET_MINUTE',
    1,
  );
  const hourBudget = integerSetting(
    env.WEATHER_PROVIDER_BUDGET_HOUR,
    1000,
    'WEATHER_PROVIDER_BUDGET_HOUR',
    1,
  );
  const dayBudget = integerSetting(
    env.WEATHER_PROVIDER_BUDGET_DAY,
    4000,
    'WEATHER_PROVIDER_BUDGET_DAY',
    1,
  );

  if (
    minuteBudget > 600 ||
    hourBudget > 5000 ||
    dayBudget > 10000 ||
    concurrency > 100 ||
    pendingLimit > 1000
  ) {
    throw new Error('Invalid weather service limits');
  }

  return {
    concurrency,
    pendingLimit,
    minuteBudget,
    hourBudget,
    dayBudget,
    deadlineMs,
  };
}
