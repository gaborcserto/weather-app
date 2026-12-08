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
  decodeText,
  elementName,
  field,
  matches,
  namespaceScope,
  documentRoot,
  text,
  type Namespaces,
  type Node,
} from '../parsing/xml/feed-xml';
import { parseNewsXml } from '../parsing/xml/news-xml.parser';
import { articleId, articleUrl, publicationDate } from './article-normalization';

const ATOM = 'http://www.w3.org/2005/Atom';
const MAX_ENTRIES = 100;

export class InvalidAtomFeedError extends Error {
  constructor() {
    super('Invalid Atom feed');
    this.name = 'InvalidAtomFeedError';
  }
}

function attr(value: unknown): string | null {
  return typeof value === 'string' ? decodeText(value) : null;
}

function nodeChildren(node: Node): Node[] {
  const name = elementName(node);

  return name ? children(node, name) : [];
}

function resolveBase(node: Node, parent: string): string | null {
  const attrs = attributes(node);
  const xmlNamespace = attrs['@_xmlns:xml'];

  if (xmlNamespace !== undefined && xmlNamespace !== 'http://www.w3.org/XML/1998/namespace') {
    return null;
  }

  const raw = attrs['@_xml:base'];

  if (raw === undefined) {
    return parent;
  }
  if (typeof raw !== 'string') {
    return null;
  }

  const value = decodeText(raw);

  return value === null ? null : value === '' ? parent : articleUrl(value, parent);
}

function headline(nodes: Node[], scope: Namespaces): string | null {
  const title = nodes.find((node) => matches(node, 'title', ATOM, scope));

  if (!title) {
    return null;
  }

  const rawType = attributes(title)['@_type'];
  const type = rawType === undefined ? 'text' : attr(rawType);

  if (type !== 'text' && type !== 'html') {
    return null;
  }

  const value = text(title);

  return value && !/[<>]/u.test(value) && (type !== 'html' || !value.includes('&')) ? value : null;
}

function selectLink(nodes: Node[], scope: Namespaces, base: string): string | null {
  for (const node of nodes) {
    if (!matches(node, 'link', ATOM, scope)) {
      continue;
    }

    const attrs = attributes(node);
    const rel = attrs['@_rel'] === undefined ? 'alternate' : attr(attrs['@_rel']);
    const type = attr(attrs['@_type']);

    if (attrs['@_type'] !== undefined && type === null) {
      continue;
    }
    if (
      rel !== 'alternate' ||
      (type !== null && type !== 'text/html' && type !== 'application/xhtml+xml')
    ) {
      continue;
    }

    const href = attr(attrs['@_href']);
    const linkBase = resolveBase(node, base);
    const url = href && linkBase ? articleUrl(href, linkBase) : null;

    if (url) {
      return url;
    }
  }

  return null;
}

function normalizeEntry(
  node: Node,
  parentScope: Namespaces,
  parentBase: string,
  sourceId: string,
): NewsArticle | null {
  const scope = namespaceScope(node, parentScope);
  const base = resolveBase(node, parentBase);

  if (!base) {
    return null;
  }

  const nodes = nodeChildren(node);
  const title = headline(nodes, scope);
  const url = selectLink(nodes, scope, base);

  if (!title || !url) {
    return null;
  }

  const id = field(nodes, 'id', ATOM, scope);
  const published = field(nodes, 'published', ATOM, scope);
  const timestamp =
    published && /^\d{4}-\d{2}-\d{2}T/i.test(published) ? publicationDate(published) : null;

  try {
    return validateNewsArticle({
      id: articleId(sourceId, id, url),
      sourceId,
      title,
      url,
      publishedAt: timestamp,
    });
  } catch (error) {
    if (error instanceof InvalidNewsArticleError) {
      return null;
    }

    throw error;
  }
}

export function normalizeAtom(input: Uint8Array, source: NewsSourceDefinition): NewsArticle[] {
  if (!isNewsSourceId(source.id)) {
    throw new InvalidAtomFeedError();
  }

  return normalizeAtomRoot(documentRoot(parseNewsXml(input)), source);
}

export function normalizeAtomRoot(root: Node | null, source: NewsSourceDefinition): NewsArticle[] {
  if (!isNewsSourceId(source.id)) {
    throw new InvalidAtomFeedError();
  }

  const empty = new Map<string, string>();

  if (!root || !matches(root, 'feed', ATOM, empty)) {
    throw new InvalidAtomFeedError();
  }

  const scope = namespaceScope(root, empty);
  const base = resolveBase(root, source.feedUrl);

  if (!base) {
    throw new InvalidAtomFeedError();
  }

  const entries = nodeChildren(root)
    .filter((node) => matches(node, 'entry', ATOM, scope))
    .slice(0, MAX_ENTRIES);

  const articles: NewsArticle[] = [];

  for (const entry of entries) {
    const article = normalizeEntry(entry, scope, base, source.id);

    if (article) {
      articles.push(article);
    }

    if (articles.length === NEWS_ARTICLES_PER_SOURCE_LIMIT) {
      break;
    }
  }

  if (entries.length && !articles.length) {
    throw new InvalidAtomFeedError();
  }

  return articles;
}
