import {
  NEWS_ARTICLES_PER_SOURCE_LIMIT,
  InvalidNewsArticleError,
  isNewsSourceId,
  validateNewsArticle,
  type NewsArticle,
} from '@weather-news/contracts';

import type { NewsSourceDefinition } from '../../sources/news-sources';
import {
  attributes,
  children,
  field,
  matches,
  namespaceScope,
  documentRoot,
  type Namespaces,
  type Node,
} from '../parsing/xml/feed-xml';
import { parseNewsXml } from '../parsing/xml/news-xml.parser';
import { articleId, articleUrl, publicationDate } from './article-normalization';
import { articleImage } from './images/article-image';

const MAX_ITEMS = 100;
const DC_NAMESPACE = 'http://purl.org/dc/elements/1.1/';

export class InvalidRssFeedError extends Error {
  constructor() {
    super('Invalid RSS feed');
    this.name = 'InvalidRssFeedError';
  }
}

function normalizeItem(
  node: Node,
  scope: Namespaces,
  source: NewsSourceDefinition,
  imagesEnabled: boolean,
): NewsArticle | null {
  const itemScope = namespaceScope(node, scope);
  const parts = children(node, 'item');
  const title = field(parts, 'title', '', itemScope);
  const link = field(parts, 'link', '', itemScope);
  const url = link ? articleUrl(link, source.feedUrl) : null;

  if (!title || !url || /[<>]/u.test(title)) {
    return null;
  }

  const guid = field(parts, 'guid', '', itemScope);
  const id = articleId(source.id, guid, url);
  const date =
    field(parts, 'pubDate', '', itemScope) ?? field(parts, 'date', DC_NAMESPACE, itemScope);
  const image = imagesEnabled ? articleImage(parts, itemScope, source) : null;

  try {
    return validateNewsArticle({
      id,
      sourceId: source.id,
      title,
      url,
      publishedAt: publicationDate(date),
      ...(image ? { image } : {}),
    });
  } catch (error) {
    if (error instanceof InvalidNewsArticleError) {
      return null;
    }

    throw error;
  }
}

/** Images are extracted only when explicitly enabled; a caller that omits the flag gets none. */
export function normalizeRss(
  input: Uint8Array,
  source: NewsSourceDefinition,
  imagesEnabled = false,
): NewsArticle[] {
  if (!isNewsSourceId(source.id)) {
    throw new InvalidRssFeedError();
  }

  return normalizeRssRoot(documentRoot(parseNewsXml(input)), source, imagesEnabled);
}

/** Images are extracted only when explicitly enabled; a caller that omits the flag gets none. */
export function normalizeRssRoot(
  root: Node | null,
  source: NewsSourceDefinition,
  imagesEnabled = false,
): NewsArticle[] {
  if (!isNewsSourceId(source.id)) {
    throw new InvalidRssFeedError();
  }

  const empty = new Map<string, string>();

  if (!root || !matches(root, 'rss', '', empty) || attributes(root)['@_version'] !== '2.0') {
    throw new InvalidRssFeedError();
  }

  const rootScope = namespaceScope(root, empty);
  const channels = children(root, 'rss').filter((node) => matches(node, 'channel', '', rootScope));
  const channel = channels[0];

  if (channels.length !== 1 || !channel) {
    throw new InvalidRssFeedError();
  }

  const scope = namespaceScope(channel, rootScope);
  const items = children(channel, 'channel')
    .filter((node) => matches(node, 'item', '', scope))
    .slice(0, MAX_ITEMS);

  const articles: NewsArticle[] = [];

  for (const item of items) {
    const article = normalizeItem(item, scope, source, imagesEnabled);

    if (article) {
      articles.push(article);
    }

    if (articles.length === NEWS_ARTICLES_PER_SOURCE_LIMIT) {
      break;
    }
  }

  if (items.length > 0 && articles.length === 0) {
    throw new InvalidRssFeedError();
  }

  return articles;
}
