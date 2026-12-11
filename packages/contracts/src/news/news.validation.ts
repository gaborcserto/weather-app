import type { NewsArticle, NewsArticleImage, NewsRequest } from './news.contracts';
import {
  NEWS_ARTICLE_ID_MAX_LENGTH,
  NEWS_ARTICLE_URL_MAX_LENGTH,
  NEWS_HEADLINE_MAX_LENGTH,
  NEWS_IMAGE_DIMENSION_MAX,
  NEWS_IMAGE_URL_MAX_LENGTH,
  NEWS_SOURCE_ID_MAX_LENGTH,
  NEWS_SOURCE_SELECTION_LIMIT,
} from './news.patterns';

const IMAGE_KEYS: ReadonlySet<string> = new Set(['url', 'width', 'height']);

export class InvalidNewsRequestError extends Error {
  constructor() {
    super('Invalid news request');
    this.name = 'InvalidNewsRequestError';
  }
}

export class InvalidNewsArticleError extends Error {
  constructor() {
    super('Invalid news article');
    this.name = 'InvalidNewsArticleError';
  }
}

export function isNewsSourceId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= NEWS_SOURCE_ID_MAX_LENGTH &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)
  );
}

/** Validates structure only; registry membership and operator activation are service concerns. */
export function validateNewsRequest(value: unknown): NewsRequest {
  if (!isRecord(value) || Object.keys(value).some((key) => key !== 'sourceIds')) {
    throw new InvalidNewsRequestError();
  }

  const sourceIds = value.sourceIds;
  if (
    !Array.isArray(sourceIds) ||
    sourceIds.length > NEWS_SOURCE_SELECTION_LIMIT ||
    !Array.from(sourceIds).every(isNewsSourceId) ||
    new Set(sourceIds).size !== sourceIds.length
  ) {
    throw new InvalidNewsRequestError();
  }

  return { sourceIds: [...sourceIds] };
}

/** Validates a normalized article without resolving URLs or sanitizing HTML. */
export function validateNewsArticle(value: unknown): NewsArticle {
  if (!isRecord(value)) {
    throw new InvalidNewsArticleError();
  }

  const { id, sourceId, title, url, publishedAt, image } = value;
  if (
    typeof id !== 'string' ||
    !isSafeText(id, NEWS_ARTICLE_ID_MAX_LENGTH) ||
    !isNewsSourceId(sourceId) ||
    typeof title !== 'string' ||
    !isSafeText(title, NEWS_HEADLINE_MAX_LENGTH) ||
    typeof url !== 'string' ||
    !isSafeArticleUrl(url) ||
    !isTimestamp(publishedAt) ||
    (image !== undefined && !isNewsArticleImage(image))
  ) {
    throw new InvalidNewsArticleError();
  }

  return {
    id,
    sourceId,
    title,
    url,
    publishedAt,
    ...(image === undefined
      ? {}
      : { image: { url: image.url, width: image.width, height: image.height } }),
  };
}

/**
 * Validates image display metadata: an absolute HTTPS URL without credentials and optional
 * positive dimensions. Which hosts a source may use is a service concern.
 */
export function isNewsArticleImage(value: unknown): value is NewsArticleImage {
  if (!isRecord(value) || Object.keys(value).some((key) => !IMAGE_KEYS.has(key))) {
    return false;
  }

  const { url, width, height } = value;

  return (
    typeof url === 'string' &&
    isSafeUrl(url, NEWS_IMAGE_URL_MAX_LENGTH, ['https:']) &&
    isDimension(width) &&
    isDimension(height)
  );
}

function isDimension(value: unknown): value is number | null {
  return (
    value === null ||
    (typeof value === 'number' &&
      Number.isInteger(value) &&
      value > 0 &&
      value <= NEWS_IMAGE_DIMENSION_MAX)
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isSafeText(value: string, limit: number): boolean {
  return (
    value.length > 0 &&
    value.trim() === value &&
    Array.from(value).length <= limit &&
    isWellFormed(value) &&
    !hasControlCharacters(value)
  );
}

function isSafeArticleUrl(value: string): boolean {
  return isSafeUrl(value, NEWS_ARTICLE_URL_MAX_LENGTH, ['https:', 'http:']);
}

function isSafeUrl(value: string, maxLength: number, protocols: readonly string[]): boolean {
  if (
    value.length > maxLength ||
    !isWellFormed(value) ||
    /[\s\\]/u.test(value) ||
    hasControlCharacters(value)
  ) {
    return false;
  }

  try {
    const parsed = new URL(value);

    return protocols.includes(parsed.protocol) && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

function isTimestamp(value: unknown): value is string | null {
  if (value === null) {
    return true;
  }
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) {
    return false;
  }
  const date = new Date(value);

  return Number.isFinite(date.getTime()) && date.toISOString() === value;
}

function isWellFormed(value: string): boolean {
  return !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value);
}

function hasControlCharacters(value: string): boolean {
  return Array.from(value).some((character) => {
    const code = character.codePointAt(0);

    return code !== undefined && (code < 32 || (code >= 127 && code <= 159));
  });
}
