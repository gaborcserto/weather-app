import type { ServiceName } from '@weather-news/contracts';

export const LOOPBACK_HOST = '127.0.0.1';
export const DEFAULT_GATEWAY_PORT = 3000;
export const DEFAULT_TCP_TIMEOUT_MS = 3000;
export const MAX_PORT = 65535;
export const MAX_TCP_TIMEOUT_MS = 30000;
export const NEWS_AGGREGATE_DEADLINE_MS = 9000;
export const NEWS_TCP_MIN_TIMEOUT_MS = NEWS_AGGREGATE_DEADLINE_MS + 1000;
export const DEFAULT_NEWS_TCP_TIMEOUT_MS = NEWS_AGGREGATE_DEADLINE_MS + 2000;

export const DEFAULT_SERVICE_PORTS: Record<ServiceName, number> = {
  weather: 3001,
  geocoding: 3002,
  calendar: 3003,
  news: 3004,
};
