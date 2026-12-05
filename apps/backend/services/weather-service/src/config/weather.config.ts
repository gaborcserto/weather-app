import { tcpTimeout } from '@weather-news/backend-common';

export interface OpenMeteoClientOptions {
  baseUrl?: string;
  timeoutMs?: number;
}

export function openMeteoConfig(
  options: OpenMeteoClientOptions = {},
  env: NodeJS.ProcessEnv = process.env,
) {
  const baseUrl = (
    options.baseUrl ??
    env.OPEN_METEO_BASE_URL ??
    'https://api.open-meteo.com/v1/forecast'
  ).replace(/\/$/, '');
  const timeoutMs = options.timeoutMs ?? Number(env.OPEN_METEO_TIMEOUT_MS ?? 5000);

  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 30000) {
    throw new Error('Invalid OPEN_METEO_TIMEOUT_MS');
  }

  const url = new URL(baseUrl);

  if (url.protocol !== 'https:' && env.NODE_ENV !== 'test') {
    throw new Error('Open-Meteo base URL must use HTTPS');
  }

  return { baseUrl, timeoutMs };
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
  const ttlMs = integerSetting(env.WEATHER_CACHE_TTL_MS, 900_000, 'WEATHER_CACHE_TTL_MS', 1);
  const retentionMs = integerSetting(
    env.WEATHER_CACHE_RETENTION_MS,
    86_400_000,
    'WEATHER_CACHE_RETENTION_MS',
    1,
  );
  const capacity = integerSetting(
    env.WEATHER_CACHE_MAX_ENTRIES,
    500,
    'WEATHER_CACHE_MAX_ENTRIES',
    1,
  );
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
    pendingLimit > 1000 ||
    capacity > 10000 ||
    retentionMs > 604_800_000 ||
    ttlMs > 900_000
  ) {
    throw new Error('Invalid weather service limits');
  }

  if (retentionMs < ttlMs) {
    throw new Error('Invalid weather cache configuration');
  }

  if (retentionMs < 86_400_000) {
    throw new Error('Invalid weather cache retention');
  }

  return {
    ttlMs,
    retentionMs,
    capacity,
    concurrency,
    pendingLimit,
    minuteBudget,
    hourBudget,
    dayBudget,
    deadlineMs,
  };
}
