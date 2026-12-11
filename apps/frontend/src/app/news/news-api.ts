import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import type {
  NewsArticle,
  NewsArticleImage,
  NewsResponse,
  NewsSource,
  NewsSourceCatalog,
  NewsSourceOutcome,
} from '@weather-news/contracts';

import {
  NEWS_ARTICLE_ID_MAX_LENGTH,
  NEWS_ARTICLE_URL_MAX_LENGTH,
  NEWS_ARTICLES_LIMIT,
  NEWS_HEADLINE_MAX_LENGTH,
  NEWS_IMAGE_DIMENSION_MAX,
  NEWS_IMAGE_URL_MAX_LENGTH,
  NEWS_SOURCE_ID_MAX_LENGTH,
  NEWS_SOURCE_REGIONS,
  NEWS_SOURCE_SELECTION_LIMIT,
  NEWS_UNAVAILABLE_REASONS,
} from '../core/contract-constants';
import {
  array,
  Decoder,
  field,
  InvalidResponseError,
  nullable,
  instant,
  oneOf,
  record,
  string,
} from '../core/http/decode';
import { freshness } from '../core/http/freshness';
import { Gateway } from '../core/http/gateway';

/** Generous bound on the configured catalog so a hostile response cannot flood the selector. */
const NEWS_CATALOG_LIMIT = 100;

function bounded(maxLength: number): Decoder<string> {
  return (value, path) => {
    const text = string(value, path);

    if (text.length === 0 || text.length > maxLength) {
      throw new InvalidResponseError(path);
    }

    return text;
  };
}

/** Only absolute http(s) links may reach an anchor; anything else could execute script. */
function articleUrl(value: unknown, path: string): string {
  const text = bounded(NEWS_ARTICLE_URL_MAX_LENGTH)(value, path);
  let url: URL;

  try {
    url = new URL(text);
  } catch {
    throw new InvalidResponseError(path);
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new InvalidResponseError(path);
  }

  return url.href;
}

function imageDimension(value: unknown): number | null | undefined {
  if (value === null) {
    return null;
  }

  return typeof value === 'number' &&
    Number.isInteger(value) &&
    value > 0 &&
    value <= NEWS_IMAGE_DIMENSION_MAX
    ? value
    : undefined;
}

/**
 * Optional image metadata. The Gateway only sends HTTPS images from a source's configured image
 * hosts when `NEWS_IMAGES_ENABLED` is true; anything else is dropped here so that the article is
 * still shown, without its image.
 * Same-origin addresses are accepted for locally served images.
 */
function articleImage(value: unknown): NewsArticleImage | undefined {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }

  const { url: raw, width: rawWidth, height: rawHeight } = value as Record<string, unknown>;
  const width = imageDimension(rawWidth);
  const height = imageDimension(rawHeight);

  if (
    typeof raw !== 'string' ||
    raw.length > NEWS_IMAGE_URL_MAX_LENGTH ||
    width === undefined ||
    height === undefined
  ) {
    return undefined;
  }

  let url: URL;

  try {
    url = new URL(raw);
  } catch {
    return undefined;
  }

  const allowed =
    (url.protocol === 'https:' || url.origin === globalThis.location?.origin) &&
    !url.username &&
    !url.password;

  return allowed ? { url: url.href, width, height } : undefined;
}

function source(value: unknown, path: string): NewsSource {
  const item = record(value, path);

  return {
    id: field(item, 'id', bounded(NEWS_SOURCE_ID_MAX_LENGTH), path),
    name: field(item, 'name', string, path),
    language: field(item, 'language', string, path),
    category: field(item, 'category', nullable(string), path),
    region: field(item, 'region', oneOf(NEWS_SOURCE_REGIONS), path),
  };
}

function article(value: unknown, path: string): NewsArticle {
  const item = record(value, path);
  const image = articleImage(item['image']);

  return {
    id: field(item, 'id', bounded(NEWS_ARTICLE_ID_MAX_LENGTH), path),
    sourceId: field(item, 'sourceId', bounded(NEWS_SOURCE_ID_MAX_LENGTH), path),
    title: field(item, 'title', bounded(NEWS_HEADLINE_MAX_LENGTH), path),
    url: field(item, 'url', articleUrl, path),
    publishedAt: field(item, 'publishedAt', nullable(instant), path),
    ...(image ? { image } : {}),
  };
}

function outcome(value: unknown, path: string): NewsSourceOutcome {
  const item = record(value, path);
  const sourceId = field(item, 'sourceId', bounded(NEWS_SOURCE_ID_MAX_LENGTH), path);

  if (item['status'] === 'available') {
    return { sourceId, status: 'available', freshness: field(item, 'freshness', freshness, path) };
  }

  if (item['status'] === 'unavailable') {
    return {
      sourceId,
      status: 'unavailable',
      reason: field(item, 'reason', oneOf(NEWS_UNAVAILABLE_REASONS), path),
    };
  }

  throw new InvalidResponseError(`${path}.status`);
}

export const decodeNewsCatalog: Decoder<NewsSourceCatalog> = (value, path) => ({
  sources: field(record(value, path), 'sources', array(source, NEWS_CATALOG_LIMIT), path),
});

export const decodeNewsResponse: Decoder<NewsResponse> = (value, path) => {
  const response = record(value, path);

  return {
    articles: field(response, 'articles', array(article, NEWS_ARTICLES_LIMIT), path),
    sources: field(response, 'sources', array(outcome, NEWS_SOURCE_SELECTION_LIMIT), path),
  };
};

@Injectable({ providedIn: 'root' })
export class NewsApi {
  private readonly gateway = inject(Gateway);

  /** Sources enabled by backend configuration; the user's selection is a separate preference. */
  sources(): Observable<NewsSourceCatalog> {
    return this.gateway.get('/v1/news/sources', {}, decodeNewsCatalog);
  }

  /** Aggregated articles; HTTP 200 may still report every source as unavailable. */
  articles(sourceIds: readonly string[]): Observable<NewsResponse> {
    if (sourceIds.length > NEWS_SOURCE_SELECTION_LIMIT) {
      throw new RangeError(`At most ${NEWS_SOURCE_SELECTION_LIMIT} sources can be requested`);
    }

    return this.gateway.get(
      '/v1/news/articles',
      { sources: sourceIds.join(',') },
      decodeNewsResponse,
    );
  }
}
