import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import type { NewsSource } from '@weather-news/contracts';

import { NewsSources } from './news-sources';

function source(id: string, region: NewsSource['region'] = 'domestic'): NewsSource {
  return { id, name: `Source ${id}`, language: 'hu', category: null, region };
}

describe('news source state', () => {
  it('drops retired publishers while preserving other saved choices and selection capacity', () => {
    const sources = TestBed.inject(NewsSources);
    sources.setCatalog([source('a'), source('b')]);
    sources.restoreEnabled(['time', 'a', 'washington-post']);

    expect(sources.enabledIds()).toEqual(['a']);
    sources.setEnabled('b', true);
    expect(sources.enabledSources().map(({ id }) => id)).toEqual(['a', 'b']);
  });
  it('derives available enabled sources in stored order and groups the catalog by region', () => {
    const sources = TestBed.inject(NewsSources);
    sources.setCatalog([source('a', 'global'), source('b'), source('c', 'european')]);
    sources.restoreEnabled(['c', 'removed', 'a', 'c']);

    expect(sources.enabledSources().map((item) => item.id)).toEqual(['c', 'a']);
    expect(sources.enabledIds()).toEqual(['c', 'removed', 'a']);
    expect(sources.groups().map((group) => group.region)).toEqual([
      'domestic',
      'european',
      'global',
    ]);
  });

  it('orders the selection by when sources were selected, independently of the catalog', () => {
    const sources = TestBed.inject(NewsSources);
    const ids = ['444', 'hvg', 'telex', 'index', 'portfolio', 'cnn', 'euronews'];
    sources.setCatalog(ids.map((id) => source(id)));
    const selected = () => sources.enabledSources().map((item) => item.id);

    sources.setEnabled('telex', true);
    sources.setEnabled('cnn', true);
    sources.setEnabled('444', true);

    expect(selected()).toEqual(['telex', 'cnn', '444']);

    sources.setEnabled('cnn', false);

    expect(selected()).toEqual(['telex', '444']);

    sources.setEnabled('cnn', true);
    sources.setEnabled('cnn', true);

    expect(selected()).toEqual(['telex', '444', 'cnn']);
    expect(sources.groups()[0]?.sources.map((item) => item.id)).toEqual(ids);
  });

  it('keeps an unavailable stored source in place for when it returns', () => {
    const sources = TestBed.inject(NewsSources);
    sources.setCatalog([source('a'), source('c')]);
    sources.restoreEnabled(['b', 'a']);

    expect(sources.enabledSources().map((item) => item.id)).toEqual(['a']);

    sources.setEnabled('c', true);
    sources.setCatalog([source('a'), source('b'), source('c')]);

    expect(sources.enabledSources().map((item) => item.id)).toEqual(['b', 'a', 'c']);
  });

  it('enables only available sources within the selection limit', () => {
    const sources = TestBed.inject(NewsSources);
    const catalog = Array.from({ length: sources.limit + 1 }, (_, index) => source(`s${index}`));
    sources.setCatalog(catalog);

    sources.setEnabled('unknown', true);

    for (const item of catalog) {
      sources.setEnabled(item.id, true);
    }

    expect(sources.enabledIds()).toHaveLength(sources.limit);
    expect(sources.isEnabled(`s${sources.limit}`)).toBe(false);
    expect(sources.limitReached()).toBe(true);

    sources.setEnabled('s0', false);

    expect(sources.limitReached()).toBe(false);
  });

  it('resolves the active filter against enabled sources', () => {
    const sources = TestBed.inject(NewsSources);
    sources.setCatalog([source('a'), source('b'), source('c')]);

    expect(sources.activeFilter()).toBeNull();

    sources.setEnabled('a', true);

    expect(sources.activeFilter()).toBe('a');

    sources.setEnabled('b', true);
    sources.selectFilter('b');

    expect(sources.activeFilter()).toBe('b');

    sources.setEnabled('b', false);
    sources.setEnabled('c', true);

    expect(sources.activeFilter()).toBe('all');

    sources.selectFilter('not-enabled');

    expect(sources.activeFilter()).toBe('all');
  });
});
