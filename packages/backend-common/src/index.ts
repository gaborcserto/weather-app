import type { ServiceName } from '@weather-news/contracts';

export interface Address {
  host: string;
  port: number;
}
const defaults: Record<ServiceName, number> = {
  weather: 3001,
  geocoding: 3002,
  calendar: 3003,
  news: 3004,
};
function numberSetting(
  value: string | undefined,
  fallback: number,
  name: string,
  max: number,
): number {
  if (value === undefined) return fallback;
  if (!/^[0-9]+$/.test(value)) throw new Error('Invalid ' + name);
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > max)
    throw new Error('Invalid ' + name);
  return parsed;
}
function hostSetting(value: string | undefined, name: string): string {
  if (value === undefined) return '127.0.0.1';
  if (!value || value.trim() !== value || /[\s/\\]/.test(value)) throw new Error('Invalid ' + name);
  return value;
}
export function serviceAddress(name: ServiceName, env: NodeJS.ProcessEnv = process.env): Address {
  const prefix = name.toUpperCase();
  return {
    host: hostSetting(env[prefix + '_HOST'], prefix + '_HOST'),
    port: numberSetting(env[prefix + '_PORT'], defaults[name], prefix + '_PORT', 65535),
  };
}
export function gatewayAddress(env: NodeJS.ProcessEnv = process.env): Address {
  return {
    host: hostSetting(env.HOST, 'HOST'),
    port: numberSetting(env.PORT, 3000, 'PORT', 65535),
  };
}
export function tcpTimeout(env: NodeJS.ProcessEnv = process.env): number {
  return numberSetting(env.TCP_TIMEOUT_MS, 3000, 'TCP_TIMEOUT_MS', 30000);
}
