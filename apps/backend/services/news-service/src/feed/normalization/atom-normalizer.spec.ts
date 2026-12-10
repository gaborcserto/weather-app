import { describe, expect, it } from 'vitest';

import type { NewsSourceDefinition } from '../../sources/news-sources';
import { InvalidAtomFeedError, normalizeAtom } from './atom-normalizer';

const source: NewsSourceDefinition = {
  id: 'test-source',
  name: 'Test',
  language: 'en',
  category: null,
  region: 'global',
  feedUrl: 'https://example.com/feed.xml',
  enabled: false,
};
const feed = (entries: string): Uint8Array =>
  Buffer.from(`<feed xmlns="http://www.w3.org/2005/Atom">${entries}</feed>`);
const entry = (body: string): string => `<entry>${body}</entry>`;

describe('normalizeAtom', () => {
  it('handles empty feeds, skips bad entries and normalizes valid entries', () => {
    expect(normalizeAtom(feed(''), source)).toEqual([]);
    const xml = feed(
      entry('<title>Bad</title>') +
        entry(
          '<id>001</id><title>Árvíz &#65; &#x1F600; &amp;#65;</title><link href="/article"/><published>2024-01-02T03:04:05Z</published>',
        ),
    );
    const articles = normalizeAtom(xml, source);

    expect(articles).toHaveLength(1);
    expect(articles[0]).toMatchObject({
      title: 'Árvíz A 😀 &#65;',
      url: 'https://example.com/article',
      sourceId: source.id,
      publishedAt: '2024-01-02T03:04:05.000Z',
    });
    expect(normalizeAtom(xml, source)).toEqual(articles);
    expect(normalizeAtom(xml, { ...source, id: 'other' })[0]?.id).not.toBe(articles[0]?.id);
  });

  it('resolves prefixed Atom elements and inherited xml:base with safe alternate links', () => {
    const xml = Buffer.from(
      '<a:feed xmlns:a="http://www.w3.org/2005/Atom" xml:base="https://example.org/root/"><a:entry xml:base="../news/"><a:title><![CDATA[Literal &#65;]]></a:title><a:link rel="self" href="bad"/><a:link rel="enclosure" href="x"/><a:link xml:base="2024/" href="story?a=1&amp;b=2"/></a:entry></a:feed>',
    );
    expect(normalizeAtom(xml, source)[0]).toMatchObject({
      title: 'Literal &#65;',
      url: 'https://example.org/news/2024/story?a=1&b=2',
    });
  });

  it('ignores extensions and rebinding and preserves case', () => {
    const xml = Buffer.from(
      '<a:feed xmlns:a="http://www.w3.org/2005/Atom" xmlns:x="urn:x"><a:entry><x:title>Wrong</x:title><a:Title>Wrong</a:Title><a:title>Right</a:title><a:link href="/ok"/><a:published xmlns:a="urn:other">2024-01-02T00:00:00Z</a:published></a:entry></a:feed>',
    );
    expect(normalizeAtom(xml, source)[0]).toMatchObject({ title: 'Right', publishedAt: null });
  });

  it('does not use updated as a publication time', () => {
    const xml = feed(
      entry(
        '<title>Title</title><link href="/a"/><published>bad</published><updated>2024-01-02T00:00:00Z</updated>',
      ),
    );
    expect(normalizeAtom(xml, source)[0]?.publishedAt).toBeNull();
  });

  it('accepts HTML-typed plain text and rejects invalid XML namespace rebinding', () => {
    expect(
      normalizeAtom(
        feed(entry('<title type="html">Plain title</title><link href="/a"/>')),
        source,
      )[0]?.title,
    ).toBe('Plain title');
    expect(() =>
      normalizeAtom(
        feed('<entry xmlns:xml="urn:other"><title>Title</title><link href="/a"/></entry>'),
        source,
      ),
    ).toThrow(InvalidAtomFeedError);
  });

  it.each(['<feed/>', '<feed xmlns="urn:other"/>', '<rss/>'])(
    'rejects unsupported roots',
    (xml) => {
      expect(() => normalizeAtom(Buffer.from(xml), source)).toThrow(InvalidAtomFeedError);
    },
  );

  it.each([
    '<title type="xhtml"><div>Title</div></title><link href="/a"/>',
    '<title type="html">&lt;b&gt;Title&lt;/b&gt;</title><link href="/a"/>',
    '<title>Title</title><link rel="self" href="/a"/>',
    '<title>Title</title><link href="http://127.0.0.1/a"/>',
  ])('rejects unusable entries safely', (body) => {
    expect(() => normalizeAtom(feed(entry(body)), source)).toThrow(InvalidAtomFeedError);
  });

  it('uses stable URL fallback and applies the article limit', () => {
    const e = entry(
      '<title type="text">Title</title><link rel="alternate" type="text/html" href="/a"/>',
    );
    const articles = normalizeAtom(feed(e.repeat(25)), source);
    expect(articles).toHaveLength(20);
    expect(articles[0]?.id).toBe(normalizeAtom(feed(e), source)[0]?.id);
  });

  it('selects the first safe HTML alternate and preserves opaque identifiers', () => {
    const body = (id: string) =>
      entry(
        `<id>${id}</id><title>Title</title><link type="application/json" href="/json"/><link href="http://localhost/a"/><link rel="alternate" href="/first"/><link href="/second"/>`,
      );
    const first = normalizeAtom(feed(body('001')), source)[0];
    const second = normalizeAtom(feed(body('01')), source)[0];

    expect(first?.url).toBe('https://example.com/first');
    expect(first?.id).not.toBe(second?.id);
  });
});
