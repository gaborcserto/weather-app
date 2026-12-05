const DAY_MS = 24 * 60 * 60_000;

function setting(env: NodeJS.ProcessEnv, name: string, fallback: number, max: number): number {
  const value = env[name];
  if (value !== undefined && !/^\d+$/.test(value)) {
    throw new Error(`Invalid ${name}`);
  }

  const parsed = Number(value ?? fallback);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > max) {
    throw new Error(`Invalid ${name}`);
  }

  return parsed;
}

export function holidaysConfig(env: NodeJS.ProcessEnv = process.env) {
  const ttlMs = setting(env, 'HOLIDAYS_CACHE_TTL_MS', DAY_MS, 30 * DAY_MS);
  const retentionMs = setting(env, 'HOLIDAYS_CACHE_RETENTION_MS', 30 * DAY_MS, 365 * DAY_MS);
  if (retentionMs < ttlMs) {
    throw new Error('Invalid holidays cache retention');
  }

  return {
    ttlMs,
    retentionMs,
    capacity: setting(env, 'HOLIDAYS_CACHE_MAX_ENTRIES', 500, 10000),
    inFlightLimit: setting(env, 'HOLIDAYS_IN_FLIGHT_LIMIT', 100, 10000),
    concurrency: setting(env, 'HOLIDAYS_PROVIDER_CONCURRENCY', 4, 100),
    minuteBudget: setting(env, 'HOLIDAYS_PROVIDER_BUDGET_MINUTE', 60, 600),
    hourBudget: setting(env, 'HOLIDAYS_PROVIDER_BUDGET_HOUR', 1000, 5000),
    dayBudget: setting(env, 'HOLIDAYS_PROVIDER_BUDGET_DAY', 4000, 10000),
  };
}
