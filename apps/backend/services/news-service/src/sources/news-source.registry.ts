import {
  InvalidNewsRequestError,
  NEWS_SOURCE_REGIONS,
  isNewsSourceId,
  validateNewsRequest,
  type NewsSource,
} from '@weather-news/contracts';

import type { NewsImageConfiguration } from './news-source-images';
import type { NewsSourceDefinition } from './news-sources';

function validateDefinition(source: NewsSourceDefinition): void {
  if (
    !source ||
    !isNewsSourceId(source.id) ||
    !validText(source.name, 100) ||
    typeof source.language !== 'string' ||
    !/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(source.language) ||
    (source.category !== null && !validText(source.category, 100)) ||
    !NEWS_SOURCE_REGIONS.includes(source.region) ||
    typeof source.enabled !== 'boolean' ||
    !validRedirectHosts(source.redirectHosts) ||
    !validImages(source.images) ||
    !validFeedUrl(source.feedUrl)
  ) {
    throw new Error('Invalid news source definition');
  }
}

function validText(value: unknown, limit: number): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= limit &&
    value.trim() === value &&
    !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value) &&
    !/\p{Cc}/u.test(value)
  );
}

/** Destination resolution and redirect security remain the HTTP client's responsibility. */
function validFeedUrl(value: unknown): boolean {
  if (typeof value !== 'string' || value.length > 2048 || /[\s\\]/u.test(value)) {
    return false;
  }

  try {
    const url = new URL(value);

    return url.protocol === 'https:' && !url.username && !url.password && !url.hash && !url.port;
  } catch {
    return false;
  }
}

/** A lowercase DNS hostname with at least one dot, no port and no trailing dot. */
function validHostname(host: unknown): boolean {
  if (typeof host !== 'string' || !/^[a-z0-9.-]+$/.test(host)) {
    return false;
  }

  try {
    const url = new URL('https://' + host);

    return (
      url.hostname === host &&
      !url.port &&
      url.hostname.includes('.') &&
      !url.hostname.endsWith('.')
    );
  } catch {
    return false;
  }
}

function validHostList(hosts: unknown): hosts is readonly string[] {
  return (
    Array.isArray(hosts) &&
    hosts.length <= 10 &&
    new Set(hosts).size === hosts.length &&
    hosts.every(validHostname)
  );
}

function validRedirectHosts(hosts: readonly string[] | undefined): boolean {
  return hosts === undefined || validHostList(hosts);
}

/** Image extraction needs a known strategy and at least one exact image host. */
function validImages(images: NewsImageConfiguration | undefined): boolean {
  if (images === undefined) {
    return true;
  }

  const { extraction, hosts } = images;

  return (
    (extraction === 'media' || extraction === 'html') && validHostList(hosts) && hosts.length > 0
  );
}

export class NewsSourceRegistry {
  private readonly sources: ReadonlyMap<string, Readonly<NewsSourceDefinition>>;

  constructor(definitions: readonly NewsSourceDefinition[]) {
    const sources = new Map<string, Readonly<NewsSourceDefinition>>();

    for (const definition of definitions) {
      validateDefinition(definition);

      if (sources.has(definition.id)) {
        throw new Error('Duplicate news source identifier');
      }

      sources.set(
        definition.id,
        Object.freeze({
          ...definition,
          redirectHosts: Object.freeze([...(definition.redirectHosts ?? [])]),
          ...(definition.images
            ? {
                images: Object.freeze({
                  ...definition.images,
                  hosts: Object.freeze([...definition.images.hosts]),
                }),
              }
            : {}),
        }),
      );
    }

    this.sources = sources;
  }

  find(id: string): Readonly<NewsSourceDefinition> | undefined {
    return this.sources.get(id);
  }

  list(): readonly Readonly<NewsSourceDefinition>[] {
    return Object.freeze(
      [...this.sources.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
    );
  }

  catalog(): readonly NewsSource[] {
    return Object.freeze(
      this.list()
        .filter((source) => source.enabled)
        .map(({ id, name, language, category, region }) =>
          Object.freeze({ id, name, language, category, region }),
        ),
    );
  }

  select(value: unknown): readonly Readonly<NewsSourceDefinition>[] {
    const { sourceIds } = validateNewsRequest(value);

    return Object.freeze(
      sourceIds.map((id) => {
        const source = this.sources.get(id);

        if (!source?.enabled) {
          throw new InvalidNewsRequestError();
        }

        return source;
      }),
    );
  }
}
