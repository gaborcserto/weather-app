import { describe, expect, it } from 'vitest';

import { europeanNewsSources } from './european.sources';
import { hungarianNewsSources } from './hungarian.sources';
import { internationalNewsSources } from './international.sources';
import { NewsSourceRegistry } from './news-source.registry';
import { configuredNewsSources, type NewsSourceDefinition } from './news-sources';

const enabledSource: NewsSourceDefinition = {
  id: 'test-source',
  name: 'Test News',
  language: 'en',
  category: null,
  region: 'global',
  feedUrl: 'https://example.com/feed',
  enabled: true,
};

describe('NewsSourceRegistry', () => {
  it('keeps the configured inventory and enables all configured sources', () => {
    const registry = new NewsSourceRegistry(configuredNewsSources);

    expect(registry.list()).toHaveLength(23);
    expect(registry.find('time')).toBeUndefined();
    expect(registry.find('washington-post')).toBeUndefined();
    expect(registry.list().every((source) => source.enabled)).toBe(true);
    expect(registry.list().every((source) => source.redirectHosts?.length === 0)).toBe(true);
    expect(registry.find('444')?.feedUrl).toBe('https://444.hu/feed');
    expect(registry.find('rtl-hu')).toMatchObject({
      language: 'hu',
      region: 'domestic',
      feedUrl: 'https://rss.rtl.hu/',
      enabled: true,
    });
    expect(registry.find('dw-en')).toMatchObject({
      language: 'en',
      region: 'european',
      feedUrl: 'https://rss.dw.com/atom/rss-en-all',
      enabled: true,
    });
    expect(registry.find('hvg')).toMatchObject({
      language: 'hu',
      region: 'domestic',
      feedUrl: 'https://hvg.hu/rss',
      enabled: true,
    });
    expect(registry.find('nyt-world')).toMatchObject({
      language: 'en',
      region: 'global',
      feedUrl: 'https://rss.nytimes.com/services/xml/rss/nyt/World.xml',
      enabled: true,
    });
    expect(registry.find('abc-news-us')?.name).toBe('ABC News (US)');
    expect(registry.find('abc-news-au')?.name).toBe('ABC News (Australia)');
    expect(registry.find('financial-times')?.region).toBe('european');
    expect(registry.find('nbc-news')?.feedUrl).toBe(
      'https://feeds.nbcnews.com/nbcnews/public/news',
    );
    expect(
      registry
        .catalog()
        .map(({ id }) => id)
        .sort(),
    ).toEqual(configuredNewsSources.map(({ id }) => id).sort());
    expect(registry.select({ sourceIds: [] })).toEqual([]);
    expect(registry.select({ sourceIds: ['444'] })[0]?.id).toBe('444');
  });

  it('composes regional definitions with consistent grouping and unique IDs', () => {
    const groups = [
      [hungarianNewsSources, 'domestic'],
      [europeanNewsSources, 'european'],
      [internationalNewsSources, 'global'],
    ] as const;

    for (const [sources, region] of groups) {
      expect(sources.every((source) => source.region === region)).toBe(true);
    }

    const ids = configuredNewsSources.map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(configuredNewsSources).toEqual([
      ...hungarianNewsSources,
      ...europeanNewsSources,
      ...internationalNewsSources,
    ]);
    const registry = new NewsSourceRegistry(configuredNewsSources);

    expect(registry.find('bbc-world')?.region).toBe('european');
    expect(registry.find('guardian-world')?.region).toBe('european');
    expect(registry.find('le-monde-world')).toMatchObject({
      feedUrl: 'https://www.lemonde.fr/en/international/rss_full.xml',
      region: 'european',
      enabled: true,
    });
    expect(registry.list().map(({ id }) => id)).toEqual([...ids].sort());
  });

  it('lists deterministically, selects enabled sources and exposes only public fields', () => {
    const registry = new NewsSourceRegistry([
      { ...enabledSource, id: 'z-source', enabled: false },
      enabledSource,
    ]);

    expect(registry.list().map((source) => source.id)).toEqual(['test-source', 'z-source']);
    expect(registry.find('missing')).toBeUndefined();
    expect(registry.select({ sourceIds: ['test-source'] })[0]?.feedUrl).toBe(enabledSource.feedUrl);
    expect(registry.catalog()).toEqual([
      { id: 'test-source', name: 'Test News', language: 'en', category: null, region: 'global' },
    ]);

    expect(() => registry.select({ sourceIds: ['missing'] })).toThrow('Invalid news request');
    expect(() => registry.select({ sourceIds: ['z-source'] })).toThrow('Invalid news request');
    expect(() => registry.select({ sourceIds: ['test-source', 'test-source'] })).toThrow();
  });

  it('keeps grouping independent of feed language', () => {
    const registry = new NewsSourceRegistry([
      { ...enabledSource, id: 'english-domestic', region: 'domestic' },
      { ...enabledSource, id: 'hungarian-european', language: 'hu', region: 'european' },
    ]);

    expect(registry.catalog().map(({ language, region }) => [language, region])).toEqual([
      ['en', 'domestic'],
      ['hu', 'european'],
    ]);
  });

  it('copies and freezes definitions and returned collections', () => {
    const input = { ...enabledSource };
    const registry = new NewsSourceRegistry([input]);

    input.name = 'Changed';

    expect(registry.find('test-source')?.name).toBe('Test News');
    expect(Object.isFrozen(registry.find('test-source'))).toBe(true);
    expect(Object.isFrozen(registry.list())).toBe(true);
    expect(Object.isFrozen(registry.catalog()[0])).toBe(true);
  });

  it('accepts paired surrogates in source metadata', () => {
    const name = 'Weather \u{1F324}';
    const registry = new NewsSourceRegistry([{ ...enabledSource, name }]);

    expect(registry.catalog()[0]?.name).toBe(name);
  });

  it.each(['a\u0000b', 'a\u007fb', 'a\u009fb', 'a\ud800b', 'a\udc00b'])(
    'rejects invalid Unicode source metadata %o',
    (name) => {
      expect(() => new NewsSourceRegistry([{ ...enabledSource, name }])).toThrow(
        'Invalid news source definition',
      );
    },
  );

  it('keeps source-specific extraction configuration without permission metadata', () => {
    const registry = new NewsSourceRegistry(configuredNewsSources);
    const configured = registry.list().filter((source) => source.images !== undefined);

    expect(configured.length).toBe(19);
    expect(configured.every((source) => !('permission' in (source.images ?? {})))).toBe(true);
    expect(registry.find('444')?.images).toEqual({ extraction: 'html', hosts: ['assets.4cdn.hu'] });
    expect(registry.find('hvg')?.images).toEqual({ extraction: 'media', hosts: ['img.hvg.hu'] });
    expect(registry.find('dw-en')?.images).toBeUndefined();
  });

  it('accepts and freezes an image configuration', () => {
    const images = { extraction: 'media', hosts: ['img.example.com'] } as const;
    const registry = new NewsSourceRegistry([{ ...enabledSource, images }]);
    const stored = registry.find('test-source')?.images;

    expect(stored).toEqual(images);
    expect(Object.isFrozen(stored)).toBe(true);
    expect(Object.isFrozen(stored?.hosts)).toBe(true);
  });

  it('rejects duplicate IDs', () => {
    expect(() => new NewsSourceRegistry([enabledSource, enabledSource])).toThrow(
      'Duplicate news source identifier',
    );
  });

  it.each([
    { id: 'Bad ID' },
    { name: '' },
    { language: 'english!' },
    { region: 'invalid' },
    { category: '' },
    { feedUrl: 'http://example.com/feed' },
    { feedUrl: 'https://a:b@example.com/feed' },
    { feedUrl: 'https://example.com/feed#fragment' },
    { images: { extraction: 'media', hosts: [] } },
    { images: { extraction: 'og', hosts: ['img.example.com'] } },
    { images: { extraction: 'media', hosts: ['IMG.example.com'] } },
    { images: { extraction: 'media', hosts: ['localhost'] } },
    { images: { extraction: 'media', hosts: ['img.example.com', 'img.example.com'] } },
  ])('rejects invalid or inconsistent definitions: %o', (changes) => {
    expect(
      () => new NewsSourceRegistry([{ ...enabledSource, ...changes } as NewsSourceDefinition]),
    ).toThrow('Invalid news source definition');
  });
});
