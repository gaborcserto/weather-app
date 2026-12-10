import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import type { NewsSource } from '@weather-news/contracts';

import { NewsSources } from './news-sources';

function source(id: string, region: NewsSource['region'] = 'domestic'): NewsSource {
  return { id, name: `Source ${id}`, language: 'hu', category: null, region };
}

describe('news source state', () => {
  it('derives enabled sources from the catalog and groups by region', () => {
    const sources = TestBed.inject(NewsSources);
    sources.setCatalog([source('a', 'global'), source('b'), source('c', 'european')]);
    sources.restoreEnabled(['c', 'removed', 'a']);

    expect(sources.enabledSources().map((item) => item.id)).toEqual(['a', 'c']);
    expect(sources.groups().map((group) => group.region)).toEqual([
      'domestic',
      'european',
      'global',
    ]);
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
