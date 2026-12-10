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

/** Bounds of one provider's traffic; every adapter owns an independent set. */
export interface ProviderLimits {
  readonly concurrency: number;
  readonly pendingLimit: number;
  readonly minuteBudget: number;
  readonly hourBudget: number;
  readonly dayBudget: number;
  readonly deadlineMs: number;
}

type LimitDefaults = Omit<ProviderLimits, 'deadlineMs'>;

/** Reads the limits named `<prefix>_CONCURRENCY`, `_PENDING`, `_BUDGET_*` and `_DEADLINE_MS`. */
function providerLimits(
  env: NodeJS.ProcessEnv,
  prefix: string,
  defaults: LimitDefaults,
): ProviderLimits {
  const gatewayTimeout = tcpTimeout(env);

  if (gatewayTimeout < 2) {
    throw new Error('Geocoding deadline must be shorter than gateway timeout');
  }

  return {
    concurrency: setting(env, `${prefix}_CONCURRENCY`, defaults.concurrency, 1, 100),
    pendingLimit: setting(env, `${prefix}_PENDING`, defaults.pendingLimit, 0, 1000),
    minuteBudget: setting(env, `${prefix}_BUDGET_MINUTE`, defaults.minuteBudget, 1, 600),
    hourBudget: setting(env, `${prefix}_BUDGET_HOUR`, defaults.hourBudget, 1, 5000),
    dayBudget: setting(env, `${prefix}_BUDGET_DAY`, defaults.dayBudget, 1, 10000),
    deadlineMs: setting(
      env,
      `${prefix}_DEADLINE_MS`,
      Math.min(2800, gatewayTimeout - 1),
      1,
      gatewayTimeout - 1,
    ),
  };
}

export function geocodingProviderConfig(env: NodeJS.ProcessEnv = process.env): ProviderLimits {
  return providerLimits(env, 'GEOCODING_PROVIDER', {
    concurrency: 4,
    pendingLimit: 20,
    minuteBudget: 60,
    hourBudget: 1000,
    dayBudget: 4000,
  });
}

/** Printable ASCII, as HTTP header values allow without encoding. */
const USER_AGENT_PATTERN = /^[\x20-\x7E]{1,200}$/;
/** An e-mail address or an https URL, without spaces or parentheses that would break the agent. */
const CONTACT_PATTERN = /^(?:[^\s@()]+@[^\s@()]+\.[^\s@()]+|https:\/\/[^\s()]+)$/;
const DEFAULT_USER_AGENT = 'weather-news-dashboard/0.1';
/** The public Nominatim service allows at most one request per second. */
const PUBLIC_MIN_INTERVAL_MS = 1000;

/**
 * Builds the identifying User-Agent: the application name, plus the operator's contact when
 * `REVERSE_GEOCODING_CONTACT` is set. No contact is invented when it is absent.
 */
function reverseUserAgent(env: NodeJS.ProcessEnv): string {
  const application = env['REVERSE_GEOCODING_USER_AGENT'] ?? DEFAULT_USER_AGENT;
  const contact = env['REVERSE_GEOCODING_CONTACT'];

  if (contact !== undefined && !CONTACT_PATTERN.test(contact)) {
    throw new Error('Invalid REVERSE_GEOCODING_CONTACT');
  }

  const userAgent = contact ? `${application} (+${contact})` : application;

  if (!USER_AGENT_PATTERN.test(userAgent) || application.trim() !== application) {
    throw new Error('Invalid REVERSE_GEOCODING_USER_AGENT');
  }

  return userAgent;
}

/**
 * Reverse geocoding runs one request at a time within a small budget, and consecutive provider
 * requests start at least `REVERSE_GEOCODING_MIN_INTERVAL_MS` apart (never less than the public
 * Nominatim service's one second). The spacing is enforced per process: several instances sharing
 * one public-service identity must together stay within the policy, which this cannot guarantee.
 */
export function reverseGeocodingProviderConfig(env: NodeJS.ProcessEnv = process.env) {
  return {
    ...providerLimits(env, 'REVERSE_GEOCODING_PROVIDER', {
      concurrency: 1,
      pendingLimit: 10,
      minuteBudget: 30,
      hourBudget: 300,
      dayBudget: 1000,
    }),
    minIntervalMs: setting(
      env,
      'REVERSE_GEOCODING_MIN_INTERVAL_MS',
      PUBLIC_MIN_INTERVAL_MS,
      PUBLIC_MIN_INTERVAL_MS,
      60_000,
    ),
    userAgent: reverseUserAgent(env),
    contactConfigured: env['REVERSE_GEOCODING_CONTACT'] !== undefined,
  };
}
