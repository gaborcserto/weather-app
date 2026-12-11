import type { NewsSourceRegion, NewsUnavailableReason } from '@weather-news/contracts';

/*
 * Runtime values of `@weather-news/contracts` that the browser needs. The package is built as
 * CommonJS for the Node services, so the frontend imports only its types and mirrors these values
 * here; `contract-constants.spec.ts` fails when a mirror drifts. See the "Browser consumption"
 * section of docs/contracts-organization.md.
 */

export const GEOCODING_RESULT_LIMIT = 10;
/** Query length bounds in Unicode code points, enforced by the contract's request validation. */
export const GEOCODING_QUERY_MIN_LENGTH = 3;
export const GEOCODING_QUERY_MAX_LENGTH = 100;

export const WEATHER_BATCH_LIMIT = 10;

export const NEWS_SOURCE_REGIONS = [
  'domestic',
  'european',
  'global',
] as const satisfies readonly NewsSourceRegion[];
export const NEWS_SOURCE_SELECTION_LIMIT = 10;
export const NEWS_SOURCE_ID_MAX_LENGTH = 64;
export const NEWS_ARTICLES_LIMIT = 100;
export const NEWS_ARTICLE_ID_MAX_LENGTH = 256;
export const NEWS_HEADLINE_MAX_LENGTH = 300;
export const NEWS_ARTICLE_URL_MAX_LENGTH = 2048;
export const NEWS_IMAGE_URL_MAX_LENGTH = 2048;
export const NEWS_IMAGE_DIMENSION_MAX = 10_000;
export const NEWS_UNAVAILABLE_REASONS = [
  'timeout',
  'provider_error',
  'invalid_data',
  'capacity',
] as const satisfies readonly NewsUnavailableReason[];
