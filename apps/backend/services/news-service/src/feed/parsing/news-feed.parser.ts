import type { NewsArticle } from '@weather-news/contracts';

import type { NewsSourceDefinition } from '../../sources/news-sources';
import { InvalidAtomFeedError, normalizeAtomRoot } from '../normalization/atom-normalizer';
import { InvalidRssFeedError, normalizeRssRoot } from '../normalization/rss-normalizer';
import { documentRoot, matches } from './xml/feed-xml';
import { parseNewsXml } from './xml/news-xml.parser';

export class InvalidNewsFeedError extends Error {
  constructor() {
    super('Invalid news feed');
    this.name = 'InvalidNewsFeedError';
  }
}

/** Images are extracted only when explicitly enabled; a caller that omits the flag gets none. */
export function processNewsFeed(
  input: Uint8Array,
  source: NewsSourceDefinition,
  imagesEnabled = false,
): NewsArticle[] {
  const root = documentRoot(parseNewsXml(input));

  if (!root) {
    throw new InvalidNewsFeedError();
  }

  const scope = new Map<string, string>();

  try {
    if (matches(root, 'rss', '', scope)) {
      return normalizeRssRoot(root, source, imagesEnabled);
    }
    if (matches(root, 'feed', 'http://www.w3.org/2005/Atom', scope)) {
      return normalizeAtomRoot(root, source);
    }
  } catch (error) {
    if (error instanceof InvalidRssFeedError || error instanceof InvalidAtomFeedError) {
      throw new InvalidNewsFeedError();
    }

    throw error;
  }

  throw new InvalidNewsFeedError();
}
