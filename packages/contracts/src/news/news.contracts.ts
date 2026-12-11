import type { DataFreshness } from '../common/freshness.contracts';

/** Application grouping configured for the current market. */
export const NEWS_SOURCE_REGIONS = ['domestic', 'european', 'global'] as const;
export type NewsSourceRegion = (typeof NEWS_SOURCE_REGIONS)[number];

export interface NewsSource {
  readonly id: string;
  readonly name: string;
  readonly language: string;
  readonly category: string | null;
  readonly region: NewsSourceRegion;
}

/** Only sources enabled by configuration appear in the catalog. */
export interface NewsSourceCatalog {
  readonly sources: readonly NewsSource[];
}

/**
 * Display metadata for an article's feed image. Present only for sources the News service's image
 * policy lets display images; the browser loads it directly from the publisher's host.
 */
export interface NewsArticleImage {
  /** Absolute HTTPS URL on a host the source's configuration allows. */
  readonly url: string;
  /** Publisher-supplied pixel dimensions, or null when absent or invalid. */
  readonly width: number | null;
  readonly height: number | null;
}

export interface NewsArticle {
  readonly id: string;
  readonly sourceId: string;
  readonly title: string;
  readonly url: string;
  readonly publishedAt: string | null;
  /** Omitted when the feed has no suitable image or news images are disabled. */
  readonly image?: NewsArticleImage;
}

export interface NewsRequest {
  readonly sourceIds: readonly string[];
}

export interface NewsTcpRequest extends NewsRequest {
  readonly requestId: string;
}

export interface NewsCatalogTcpRequest {
  readonly requestId: string;
}

export const NEWS_UNAVAILABLE_REASONS = [
  'timeout',
  'provider_error',
  'invalid_data',
  'capacity',
] as const;
export type NewsUnavailableReason = (typeof NEWS_UNAVAILABLE_REASONS)[number];

/** An available source may have no articles; unavailable sources have no freshness. */
export type NewsSourceOutcome =
  | { readonly sourceId: string; readonly status: 'available'; readonly freshness: DataFreshness }
  | {
      readonly sourceId: string;
      readonly status: 'unavailable';
      readonly reason: NewsUnavailableReason;
    };

/** A response can contain available and unavailable sources, including all unavailable. */
export interface NewsResponse {
  readonly articles: readonly NewsArticle[];
  readonly sources: readonly NewsSourceOutcome[];
}
