import { describe, expect, it } from 'vitest';

import type { NewsSourceDefinition } from '../../sources/news-sources';
import { InvalidRssFeedError, normalizeRss } from './rss-normalizer';

const source: NewsSourceDefinition = {
  id: 'test-source',
  name: 'Test',
  language: 'en',
  category: null,
  region: 'global',
  feedUrl: 'https://example.com/feed.xml',
  enabled: false,
};
const feed = (items: string): Uint8Array =>
  Buffer.from(`<rss version="2.0"><channel>${items}</channel></rss>`);
const item = (content: string): string => `<item>${content}</item>`;

describe('normalizeRss', () => {
  it('normalizes valid items, skips invalid ones and preserves source-scoped identity', () => {
    const xml = feed(
      item(
        '<title>Árvíz &#65; &#x1F600; &amp;#65;</title><link>/story</link><guid>001</guid><pubDate>Tue, 03 Jun 2003 09:39:21 GMT</pubDate>',
      ) +
        item('<title>Missing link</title>') +
        item('<title><![CDATA[Literal &#65;]]></title><link>https://example.org/a</link>'),
    );
    const articles = normalizeRss(xml, source);

    expect(articles).toHaveLength(2);
    expect(articles[0]).toMatchObject({
      title: 'Árvíz A 😀 &#65;',
      url: 'https://example.com/story',
      sourceId: 'test-source',
      publishedAt: '2003-06-03T09:39:21.000Z',
    });
    expect(articles[1]).toMatchObject({ title: 'Literal &#65;', publishedAt: null });
    expect(normalizeRss(xml, source)).toEqual(articles);
    expect(normalizeRss(xml, { ...source, id: 'another' })[0]?.id).not.toBe(articles[0]?.id);
  });

  it('supports empty feeds and deterministic URL fallback', () => {
    expect(normalizeRss(feed(''), source)).toEqual([]);
    const xml = feed(item('<title>One</title><link>/story</link><pubDate>not a date</pubDate>'));
    expect(normalizeRss(xml, source)[0]).toMatchObject({
      publishedAt: null,
      url: 'https://example.com/story',
    });
    const oversizedGuid = feed(
      item(`<title>Other</title><link>/story</link><guid>${'x'.repeat(2049)}</guid>`),
    );
    expect(normalizeRss(oversizedGuid, source)[0]?.id).toBe(normalizeRss(xml, source)[0]?.id);
  });

  it('does not silently repair an invalid calendar date', () => {
    const xml = feed(
      item('<title>Title</title><link>/a</link><pubDate>31 Feb 2024 10:00:00 GMT</pubDate>'),
    );
    expect(normalizeRss(xml, source)[0]?.publishedAt).toBeNull();
  });

  it('accepts standard RSS dates with named North American time zones', () => {
    const xml = feed(
      item('<title>Title</title><link>/a</link><pubDate>03 Jun 2003 09:39:21 EDT</pubDate>'),
    );
    expect(normalizeRss(xml, source)[0]?.publishedAt).toBe('2003-06-03T13:39:21.000Z');
  });

  it.each([
    '<feed/>',
    '<rss version="1.0"><channel/></rss>',
    '<rss version="2.0"/>',
    '<rss version="2.0"><channel/><channel/></rss>',
  ])('rejects unsupported structure', (xml) => {
    expect(() => normalizeRss(Buffer.from(xml), source)).toThrow(InvalidRssFeedError);
  });

  it('uses the namespace URI for extensions and ignores conflicting names', () => {
    const xml = Buffer.from(
      '<rss version="2.0" xmlns:z="http://purl.org/dc/elements/1.1/"><channel><item><z:title>Wrong</z:title><title>Right</title><link>/a</link><z:date>2024-01-02T00:00:00Z</z:date></item></channel></rss>',
    );
    expect(normalizeRss(xml, source)[0]).toMatchObject({
      title: 'Right',
      publishedAt: '2024-01-02T00:00:00.000Z',
    });
  });

  it('respects namespace rebinding and case-sensitive RSS names', () => {
    const xml = Buffer.from(
      '<rss version="2.0" xmlns:z="http://purl.org/dc/elements/1.1/"><channel><item xmlns:z="urn:other"><Title>Wrong case</Title><title>Right</title><link>/a</link><z:date>2024-01-02T00:00:00Z</z:date></item></channel></rss>',
    );
    expect(normalizeRss(xml, source)[0]).toMatchObject({ title: 'Right', publishedAt: null });
  });

  it('distinguishes GUIDs with leading zeroes and case', () => {
    const article = (guid: string) =>
      normalizeRss(feed(item(`<title>Title</title><link>/a</link><guid>${guid}</guid>`)), source)[0]
        ?.id;
    expect(new Set([article('001'), article('01'), article('abc'), article('ABC')]).size).toBe(4);
  });

  it.each([
    'javascript:alert(1)',
    'http://127.0.0.1/a',
    'https://user:pass@example.com/',
    'http://localhost/a',
  ])('rejects unsafe links', (url) => {
    expect(() =>
      normalizeRss(feed(item(`<title>Title</title><link>${url}</link>`)), source),
    ).toThrow(InvalidRssFeedError);
  });

  it('limits articles and rejects unsafe titles and malformed references', () => {
    const valid = item('<title>Title</title><link>/a</link>');
    expect(normalizeRss(feed(valid.repeat(25)), source)).toHaveLength(20);
    expect(() =>
      normalizeRss(feed(item('<title>&lt;script&gt;</title><link>/a</link>')), source),
    ).toThrow(InvalidRssFeedError);
    expect(() =>
      normalizeRss(feed(item('<title>&unknown;</title><link>/a</link>')), source),
    ).toThrow(InvalidRssFeedError);
    expect(() =>
      normalizeRss(feed(item(`<title>${'a'.repeat(301)}</title><link>/a</link>`)), source),
    ).toThrow(InvalidRssFeedError);
  });

  describe('article images', () => {
    const hosts = ['img.example.com'];
    const mediaSource: NewsSourceDefinition = { ...source, images: { extraction: 'media', hosts } };
    const htmlSource: NewsSourceDefinition = { ...source, images: { extraction: 'html', hosts } };
    const mediaFeed = (content: string): Uint8Array =>
      Buffer.from(
        `<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel><item><title>Story</title><link>/story</link>${content}</item></channel></rss>`,
      );
    const thumbnail = mediaFeed('<media:thumbnail url="https://img.example.com/a.jpg"/>');

    it('extracts images only when enabled and keeps the headline when disabled', () => {
      const enabled = normalizeRss(thumbnail, mediaSource, true);
      const disabled = normalizeRss(thumbnail, mediaSource, false);

      expect(enabled[0]?.image).toEqual({
        url: 'https://img.example.com/a.jpg',
        width: null,
        height: null,
      });
      expect(disabled[0]).not.toHaveProperty('image');
      expect(disabled[0]?.title).toBe('Story');
      expect(normalizeRss(thumbnail, mediaSource)[0]).not.toHaveProperty('image');
    });

    it('extracts nothing for sources without an image configuration', () => {
      expect(normalizeRss(thumbnail, source, true)[0]).not.toHaveProperty('image');
    });

    it('reads image enclosures, thumbnails, image content and media groups', () => {
      const articles = normalizeRss(
        mediaFeed(`
          <enclosure url="https://img.example.com/audio.mp3" type="audio/mpeg" length="1"/>
          <media:content url="https://img.example.com/video.mp4" medium="video" width="1920"/>
          <media:group>
            <media:content url="https://img.example.com/small.jpg" medium="image" width="320" height="180"/>
            <media:content url="https://img.example.com/wide.jpg?w=960&amp;h=540" type="image/jpeg" width="960" height="540"/>
          </media:group>
          <enclosure url="https://img.example.com/enclosure.png" type="image/png"/>`),
        mediaSource,
        true,
      );

      expect(articles[0]?.image).toEqual({
        url: 'https://img.example.com/wide.jpg?w=960&h=540',
        width: 960,
        height: 540,
      });
    });

    it('ignores non-image media and images on other hosts', () => {
      const articles = normalizeRss(
        mediaFeed(`
          <enclosure url="https://img.example.com/clip.jpg" type="video/mp4"/>
          <media:content url="https://img.example.com/movie" type="video/mp4"/>
          <media:thumbnail url="https://tracker.example.net/a.jpg"/>`),
        mediaSource,
        true,
      );

      expect(articles[0]).not.toHaveProperty('image');
      expect(articles[0]?.title).toBe('Story');
    });

    it('reads embedded HTML images for sources configured for HTML extraction, such as 444', () => {
      const html =
        '<p><img src="https://img.example.com/pixel.gif" width="1" height="1"/><img src="https://img.example.com/lead.webp" width="1200" height="675"/></p>';
      const encoded = mediaFeed(`<content:encoded><![CDATA[${html}]]></content:encoded>`);
      const described = mediaFeed(`<description><![CDATA[${html}]]></description>`);
      const expected = { url: 'https://img.example.com/lead.webp', width: 1200, height: 675 };

      expect(normalizeRss(encoded, htmlSource, true)[0]?.image).toEqual(expected);
      expect(normalizeRss(described, htmlSource, true)[0]?.image).toEqual(expected);
      expect(normalizeRss(encoded, mediaSource, true)[0]).not.toHaveProperty('image');
      expect(normalizeRss(encoded, htmlSource, false)[0]).not.toHaveProperty('image');
    });

    it.each([
      ['plain HTTP', 'http://img.example.com/a.jpg'],
      ['another host', 'https://cdn.example.net/a.jpg'],
      ['credentials', 'https://user:secret@img.example.com/a.jpg'],
      ['an explicit port', 'https://img.example.com:8443/a.jpg'],
      ['an IP literal', 'https://192.0.2.1/a.jpg'],
      ['a non-image extension', 'https://img.example.com/a.svg'],
    ])('rejects image URLs with %s while keeping the headline', (_case, url) => {
      const article = normalizeRss(
        mediaFeed(`<media:thumbnail url="${url}"/>`),
        mediaSource,
        true,
      )[0];

      expect(article).not.toHaveProperty('image');
      expect(article?.title).toBe('Story');
    });
  });
});
