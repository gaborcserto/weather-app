export const serviceNames = ['weather', 'geocoding', 'calendar', 'news'] as const;
export type ServiceName = (typeof serviceNames)[number];
export const pingPatterns: Record<ServiceName, string> = {
  weather: 'weather.ping',
  geocoding: 'geocoding.ping',
  calendar: 'calendar.ping',
  news: 'news.ping',
};
export interface PingRequest {
  requestId: string;
}
export interface PingResponse {
  service: ServiceName;
}
export interface ApiErrorResponse {
  statusCode: number;
  code: string;
  message: string;
  requestId: string;
  retryable: boolean;
}
