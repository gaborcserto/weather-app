import type { ServiceName } from '@weather-news/contracts';

import {
  DEFAULT_SERVICE_PORTS,
  DEFAULT_GATEWAY_PORT,
  DEFAULT_TCP_TIMEOUT_MS,
  DEFAULT_NEWS_TCP_TIMEOUT_MS,
  NEWS_TCP_MIN_TIMEOUT_MS,
  MAX_PORT,
  MAX_TCP_TIMEOUT_MS,
  LOOPBACK_HOST,
} from './config.constants';
import type { Address } from './config.types';

function numberSetting(
  value: string | undefined,
  fallback: number,
  name: string,
  max: number,
): number {
  if (value === undefined) {
    return fallback;
  }

  if (!/^[0-9]+$/.test(value)) {
    throw new Error('Invalid ' + name);
  }

  const parsed = Number(value);

  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > max) {
    throw new Error('Invalid ' + name);
  }

  return parsed;
}

function hostSetting(value: string | undefined, name: string): string {
  if (value === undefined) {
    return LOOPBACK_HOST;
  }

  if (!value || value.trim() !== value || /[\s/\\]/.test(value)) {
    throw new Error('Invalid ' + name);
  }

  return value;
}

export function serviceAddress(name: ServiceName, env: NodeJS.ProcessEnv = process.env): Address {
  const prefix = name.toUpperCase();

  return {
    host: hostSetting(env[prefix + '_HOST'], prefix + '_HOST'),
    port: numberSetting(
      env[prefix + '_PORT'],
      DEFAULT_SERVICE_PORTS[name],
      prefix + '_PORT',
      MAX_PORT,
    ),
  };
}

export function gatewayAddress(env: NodeJS.ProcessEnv = process.env): Address {
  return {
    host: hostSetting(env.HOST, 'HOST'),
    port: numberSetting(env.PORT, DEFAULT_GATEWAY_PORT, 'PORT', MAX_PORT),
  };
}

export function tcpTimeout(env: NodeJS.ProcessEnv = process.env): number {
  return numberSetting(
    env.TCP_TIMEOUT_MS,
    DEFAULT_TCP_TIMEOUT_MS,
    'TCP_TIMEOUT_MS',
    MAX_TCP_TIMEOUT_MS,
  );
}

export function newsTcpTimeout(env: NodeJS.ProcessEnv = process.env): number {
  const timeout = numberSetting(
    env.NEWS_TCP_TIMEOUT_MS,
    DEFAULT_NEWS_TCP_TIMEOUT_MS,
    'NEWS_TCP_TIMEOUT_MS',
    MAX_TCP_TIMEOUT_MS,
  );
  if (timeout < NEWS_TCP_MIN_TIMEOUT_MS) {
    throw new Error('Invalid NEWS_TCP_TIMEOUT_MS');
  }

  return timeout;
}
