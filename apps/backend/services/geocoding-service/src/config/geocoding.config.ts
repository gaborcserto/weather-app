import { tcpTimeout } from '@weather-news/backend-common';

const DAY = 24 * 60 * 60_000;

function setting(
  env: NodeJS.ProcessEnv,
  name: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const value = env[name];

  if (value !== undefined && !/^\d+$/.test(value)) {
    throw new Error(`Invalid ${name}`);
  }

  const parsed = Number(value ?? fallback);

  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`Invalid ${name}`);
  }

  return parsed;
}

export function geocodingCacheConfig(env: NodeJS.ProcessEnv = process.env) {
  const ttlMs = setting(env, 'GEOCODING_CACHE_TTL_MS', DAY, 1, 7 * DAY);
  const retentionMs = setting(env, 'GEOCODING_CACHE_RETENTION_MS', 7 * DAY, 1, 7 * DAY);

  if (retentionMs < ttlMs) {
    throw new Error('Invalid geocoding cache retention');
  }

  return {
    ttlMs,
    retentionMs,
    negativeTtlMs: setting(env, 'GEOCODING_NEGATIVE_TTL_MS', 5 * 60_000, 1, DAY),
    capacity: setting(env, 'GEOCODING_CACHE_MAX_ENTRIES', 500, 1, 10000),
    inFlightLimit: setting(env, 'GEOCODING_IN_FLIGHT_LIMIT', 500, 1, 10000),
  };
}

export function geocodingProviderConfig(env: NodeJS.ProcessEnv = process.env) {
  const gatewayTimeout = tcpTimeout(env);

  if (gatewayTimeout < 2) {
    throw new Error('Geocoding deadline must be shorter than gateway timeout');
  }

  return {
    concurrency: setting(env, 'GEOCODING_PROVIDER_CONCURRENCY', 4, 1, 100),
    pendingLimit: setting(env, 'GEOCODING_PROVIDER_PENDING', 20, 0, 1000),
    minuteBudget: setting(env, 'GEOCODING_PROVIDER_BUDGET_MINUTE', 60, 1, 600),
    hourBudget: setting(env, 'GEOCODING_PROVIDER_BUDGET_HOUR', 1000, 1, 5000),
    dayBudget: setting(env, 'GEOCODING_PROVIDER_BUDGET_DAY', 4000, 1, 10000),
    deadlineMs: setting(
      env,
      'GEOCODING_PROVIDER_DEADLINE_MS',
      Math.min(2800, gatewayTimeout - 1),
      1,
      gatewayTimeout - 1,
    ),
  };
}
