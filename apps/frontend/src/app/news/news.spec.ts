import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type {
  NewsArticle,
  NewsResponse,
  NewsSource,
  NewsSourceCatalog,
} from '@weather-news/contracts';

import { NewsFeed } from './news';
import { NewsApi } from './news-api';
import { NewsArticles } from './news-articles';
import { NewsCatalog } from './news-catalog';
import { NewsPage } from './news-page';
import { NewsSources } from './news-sources';

const catalog: readonly NewsSource[] = [
  { id: 'a', name: 'Example A', language: 'hu', category: null, region: 'domestic' },
  { id: 'b', name: 'Example B', language: 'en', category: 'World', region: 'global' },
];

const articles: readonly NewsArticle[] = [
  { id: '1', sourceId: 'a', title: 'Headline A', url: 'https://example.com/a', publishedAt: null },
  {
    id: '2',
    sourceId: 'b',
    title: 'Headline B',
    url: 'https://example.com/b',
    publishedAt: '2026-12-08T10:00:00Z',
  },
];
const freshness = {
  retrievedAt: '2026-12-08T10:00:00Z',
  staleAt: '2026-12-08T10:15:00Z',
  isStale: false,
};

/** Gateway stand-in; replace a handler to simulate failures. */
const api = {
  sources: vi.fn((): Observable<NewsSourceCatalog> => of({ sources: [...catalog] })),
  articles: vi.fn((ids: readonly string[]): Observable<NewsResponse> =>
    of({
      articles: articles.filter((article) => ids.includes(article.sourceId)),
      sources: ids.map((sourceId) => ({ sourceId, status: 'available' as const, freshness })),
    }),
  ),
};

function seed(): NewsSources {
  TestBed.overrideProvider(NewsApi, { useValue: api });

  return TestBed.inject(NewsSources);
}

// The scrollable source selector reveals its selection; jsdom has no element scrolling.
beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value: vi.fn() });
});

afterEach(() => {
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
  vi.clearAllMocks();
});

describe('news feed', () => {
  it('is hidden when no source is enabled', async () => {
    seed();
    const fixture = TestBed.createComponent(NewsFeed);
    await fixture.whenStable();

    expect((fixture.nativeElement as HTMLElement).querySelector('section')).toBeNull();
    expect(api.sources).not.toHaveBeenCalled();
    expect(api.articles).not.toHaveBeenCalled();
  });

  it('omits the selector for one enabled source and shows only its headlines', async () => {
    seed().restoreEnabled(['a']);
    const fixture = TestBed.createComponent(NewsFeed);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('app-segmented-control')).toBeNull();
    expect(element.textContent).toContain('Headline A');
    expect(element.textContent).not.toContain('Headline B');
  });

  it('lays out each card as source, headline link and date with an external marker', async () => {
    seed().restoreEnabled(['a', 'b']);
    const fixture = TestBed.createComponent(NewsFeed);
    await fixture.whenStable();
    const cards = [...(fixture.nativeElement as HTMLElement).querySelectorAll('article')];
    const dated = cards.find((card) => card.textContent.includes('Headline B'));
    const order = [...(dated?.children ?? [])].map((child) => child.className || child.localName);

    expect(order).toEqual(['source', 'h3', 'meta']);
    expect(dated?.querySelector('.source')?.textContent.trim()).toBe('Example B');
    expect(dated?.querySelector('h3 a')?.getAttribute('target')).toBe('_blank');
    expect(dated?.querySelector('h3 a')?.textContent).toContain('opens in a new tab');
    expect(dated?.querySelector('.meta time')?.getAttribute('datetime')).toBe(
      '2026-12-08T10:00:00Z',
    );
    expect(dated?.querySelector('.meta .external')?.getAttribute('aria-hidden')).toBe('true');

    const undated = cards.find((card) => card.textContent.includes('Headline A'));

    expect(undated?.querySelector('.meta time')).toBeNull();
    expect(undated?.querySelector('.meta .external')).not.toBeNull();
  });

  it('filters by source with All meaning every enabled source', async () => {
    const sources = seed();
    sources.restoreEnabled(['a', 'b']);
    const fixture = TestBed.createComponent(NewsFeed);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const radios = element.querySelectorAll<HTMLInputElement>('input[type=radio]');

    expect([...radios].map((radio) => radio.parentElement?.textContent?.trim())).toEqual([
      'All',
      'Example A',
      'Example B',
    ]);
    expect(element.querySelectorAll('article')).toHaveLength(2);

    radios[2]?.click();
    await fixture.whenStable();

    expect(element.textContent).not.toContain('Headline A');
    expect(element.querySelector('a')?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(element.querySelector('time')?.getAttribute('datetime')).toBe('2026-12-08T10:00:00Z');

    sources.setEnabled('b', false);
    await fixture.whenStable();

    expect(element.querySelector('app-segmented-control')).toBeNull();
    expect(element.textContent).toContain('Headline A');
    expect(api.articles.mock.calls.map(([ids]) => ids.join())).toEqual(['a,b', 'a']);
  });

  it('orders the source filter by selection and requests one key for the same set', async () => {
    const sources = seed();
    sources.restoreEnabled(['b', 'a']);
    const fixture = TestBed.createComponent(NewsFeed);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const labels = () =>
      [...element.querySelectorAll('app-segmented-control label')].map((label) =>
        label.textContent?.trim(),
      );

    expect(labels()).toEqual(['All', 'Example B', 'Example A']);
    expect(api.articles.mock.calls.map(([ids]) => ids.join())).toEqual(['a,b']);

    sources.setEnabled('b', false);
    sources.setEnabled('b', true);
    await fixture.whenStable();

    expect(labels()).toEqual(['All', 'Example A', 'Example B']);
    expect(api.articles).toHaveBeenCalledTimes(1);
  });

  it('requests once per followed set; changing the filter does not request', async () => {
    const sources = seed();
    sources.restoreEnabled(['a', 'b']);
    const fixture = TestBed.createComponent(NewsFeed);
    await fixture.whenStable();

    sources.selectFilter('a');
    await fixture.whenStable();

    expect(api.sources).toHaveBeenCalledTimes(1);
    expect(api.articles).toHaveBeenCalledTimes(1);
  });

  it('shows an error with retry, then keeps earlier headlines when a refresh fails', async () => {
    api.articles.mockReturnValueOnce(throwError(() => new Error('offline')));
    seed().restoreEnabled(['a']);
    const fixture = TestBed.createComponent(NewsFeed);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('[role=alert]')?.textContent).toContain(
      'Headlines could not be loaded.',
    );

    element.querySelector<HTMLButtonElement>('button.retry')?.click();
    await fixture.whenStable();

    expect(element.textContent).toContain('Headline A');

    api.articles.mockReturnValueOnce(throwError(() => new Error('offline')));
    TestBed.inject(NewsArticles).retry();
    await fixture.whenStable();

    expect(element.textContent).toContain('Headline A');
    expect(element.textContent).toContain('Showing earlier headlines');
  });

  it('names followed sources the response reports as unavailable', async () => {
    api.articles.mockReturnValueOnce(
      of({
        articles: [articles[0]].filter((article) => article !== undefined),
        sources: [
          { sourceId: 'a', status: 'available', freshness },
          { sourceId: 'b', status: 'unavailable', reason: 'timeout' },
        ],
      }),
    );
    seed().restoreEnabled(['a', 'b']);
    const fixture = TestBed.createComponent(NewsFeed);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('.partial')?.textContent).toContain(
      'Headlines from Example B are unavailable right now.',
    );
    expect(element.textContent).toContain('Headline A');
  });

  it('shows a catalog failure instead of hiding followed news', async () => {
    api.sources.mockReturnValueOnce(throwError(() => new Error('unavailable')));
    seed().restoreEnabled(['a']);
    const fixture = TestBed.createComponent(NewsFeed);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.textContent).toContain('News sources could not be loaded.');

    element.querySelector<HTMLButtonElement>('button.retry')?.click();
    await fixture.whenStable();

    expect(TestBed.inject(NewsCatalog).status()).toBe('ready');
    expect(element.textContent).toContain('Headline A');
  });
});

describe('news page', () => {
  it('shows the source filter and articles without a source configuration panel', async () => {
    TestBed.overrideProvider(ActivatedRoute, { useValue: { paramMap: of(convertToParamMap({})) } });
    seed().restoreEnabled(['a', 'b']);
    const fixture = TestBed.createComponent(NewsPage);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('h1')?.textContent).toContain('News');
    expect(element.querySelector('app-segmented-control')?.textContent).toContain('All');
    expect(element.textContent).toContain('Headline A');
    expect(element.querySelector('app-news-source-manager')).toBeNull();
    expect(element.querySelector('#news-sources-heading')).toBeNull();
  });
});
