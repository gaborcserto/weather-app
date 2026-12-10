import { afterEach, describe, expect, it, vi } from 'vitest';

import type { NewsSourceDefinition } from '../../sources/news-sources';
import { InvalidNewsFeedError, processNewsFeed } from './news-feed.parser';
import * as xml from './xml/news-xml.parser';

const source: NewsSourceDefinition = {
  id: 'test-source',
  name: 'Test',
  language: 'en',
  category: null,
  region: 'global',
  feedUrl: 'https://example.com/feed',
  enabled: false,
};
const bytes = (value: string): Uint8Array => Buffer.from(value);
const rss = (items: string): Uint8Array =>
  bytes(`<rss version="2.0"><channel>${items}</channel></rss>`);
const atom = (entries: string): Uint8Array =>
  bytes(`<feed xmlns="http://www.w3.org/2005/Atom">${entries}</feed>`);

describe('processNewsFeed', () => {
  afterEach(() => vi.restoreAllMocks());

  it('parses RSS once and preserves configured source identity while skipping invalid items', () => {
    const parse = vi.spyOn(xml, 'parseNewsXml');

    const result = processNewsFeed(
      rss(
        '<item><title>bad</title></item><item><title>Good</title><link>/a</link><guid>001</guid></item>',
      ),
      source,
    );

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      title: 'Good',
      sourceId: source.id,
      url: 'https://example.com/a',
    });
    expect(parse).toHaveBeenCalledTimes(1);
  });

  it('parses prefixed Atom once and keeps updated distinct from published', () => {
    const parse = vi.spyOn(xml, 'parseNewsXml');
    const input = bytes(
      '<a:feed xmlns:a="http://www.w3.org/2005/Atom"><a:entry><a:title>Good</a:title><a:link href="/a"/><a:updated>2024-01-02T00:00:00Z</a:updated></a:entry></a:feed>',
    );
    expect(processNewsFeed(input, source)[0]).toMatchObject({
      sourceId: source.id,
      title: 'Good',
      publishedAt: null,
    });
    expect(parse).toHaveBeenCalledTimes(1);
  });

  it('accepts empty feeds and uses the same article limit for both formats', () => {
    expect(processNewsFeed(rss(''), source)).toEqual([]);
    expect(processNewsFeed(atom(''), source)).toEqual([]);
    expect(
      processNewsFeed(rss('<item><title>T</title><link>/a</link></item>'.repeat(25)), source),
    ).toHaveLength(20);
    expect(
      processNewsFeed(atom('<entry><title>T</title><link href="/a"/></entry>'.repeat(25)), source),
    ).toHaveLength(20);
  });

  it('uses the same normalized identity and fields for equivalent RSS and Atom articles', () => {
    const rssArticle = processNewsFeed(
      rss('<item><title>Title</title><link>/a</link><guid>001</guid></item>'),
      source,
    );
    const atomArticle = processNewsFeed(
      atom('<entry><title>Title</title><link href="/a"/><id>001</id></entry>'),
      source,
    );
    expect(atomArticle).toEqual(rssArticle);
  });

  it('limits examined items consistently for both formats', () => {
    const rssItems =
      '<item><title>bad</title></item>'.repeat(100) +
      '<item><title>Good</title><link>/a</link></item>';
    const atomEntries =
      '<entry><title>bad</title></entry>'.repeat(100) +
      '<entry><title>Good</title><link href="/a"/></entry>';
    expect(() => processNewsFeed(rss(rssItems), source)).toThrow(InvalidNewsFeedError);
    expect(() => processNewsFeed(atom(atomEntries), source)).toThrow(InvalidNewsFeedError);
  });

  it.each([
    '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"/>',
    '<feed xmlns="urn:wrong"/>',
    '<rss version="2.0"/><rss version="2.0"/>',
    '<rss version="2.0"><channel/></rss><rss version="2.0"><channel/></rss>',
    '<rss version="2.0"><channel/><channel/></rss>',
  ])('rejects unsupported or ambiguous feeds', (input) => {
    expect(() => processNewsFeed(bytes(input), source)).toThrow(InvalidNewsFeedError);
  });

  it('translates unusable feed errors and preserves safe XML security errors', () => {
    expect(() => processNewsFeed(rss('<item><title>bad</title></item>'), source)).toThrow(
      InvalidNewsFeedError,
    );
    expect(() => processNewsFeed(atom('<entry><title>bad</title></entry>'), source)).toThrow(
      InvalidNewsFeedError,
    );
    expect(() => processNewsFeed(bytes('<!DOCTYPE rss><rss/>'), source)).toThrow(
      new xml.NewsXmlError('PROHIBITED'),
    );
    expect(() => processNewsFeed(bytes('<rss><secret></rss>'), source)).toThrow(
      new xml.NewsXmlError('INVALID_XML'),
    );
    expect(() => processNewsFeed(new Uint8Array(1024 * 1024 + 1), source)).toThrow(
      new xml.NewsXmlError('TOO_LARGE'),
    );
    expect(() => processNewsFeed(Uint8Array.from([0xff]), source)).toThrow(
      new xml.NewsXmlError('INVALID_ENCODING'),
    );
  });
});
