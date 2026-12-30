import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type {
  NewsArticle,
  NewsResponse,
  NewsSource,
  NewsSourceCatalog,
} from '@weather-news/contracts';

import { LanguageService } from '../language.service';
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

const respondWith =
  (list: readonly NewsArticle[]) =>
  (ids: readonly string[]): Observable<NewsResponse> =>
    of({
      articles: list.filter((article) => ids.includes(article.sourceId)),
      sources: ids.map((sourceId) => ({ sourceId, status: 'available' as const, freshness })),
    });

const api = {
  sources: vi.fn((): Observable<NewsSourceCatalog> => of({ sources: [...catalog] })),
  articles: vi.fn(respondWith(articles)),
};

function seed(): NewsSources {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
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
  api.articles.mockImplementation(respondWith(articles));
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

  it('lays out text-only cards as source and time, headline link and an external marker', async () => {
    seed().restoreEnabled(['a', 'b']);
    const fixture = TestBed.createComponent(NewsFeed);
    await fixture.whenStable();
    const cards = [...(fixture.nativeElement as HTMLElement).querySelectorAll('article')];
    const dated = cards.find((card) => card.textContent.includes('Headline B'));
    const content = dated?.querySelector('.content');
    const order = [...(content?.children ?? [])].map((child) => child.className || child.localName);

    expect(dated?.querySelector('.media, img')).toBeNull();
    expect(order).toEqual(['meta', 'h3', 'external']);
    expect(dated?.querySelector('.meta .source')?.textContent.trim()).toBe('Example B');
    expect(dated?.querySelector('h3 a')?.getAttribute('target')).toBe('_blank');
    expect(dated?.querySelector('h3 a')?.textContent).toContain('opens in a new tab');
    expect(dated?.querySelector('.meta time')?.getAttribute('datetime')).toBe(
      '2026-12-08T10:00:00Z',
    );
    expect(dated?.querySelector('.external')?.getAttribute('aria-hidden')).toBe('true');
    expect(dated?.querySelectorAll('a, button')).toHaveLength(1);

    const undated = cards.find((card) => card.textContent.includes('Headline A'));

    expect(undated?.querySelector('.meta time')).toBeNull();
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

  it('shows loading and prevents duplicate retries while a request is pending', async () => {
    const pending = new Subject<NewsResponse>();
    api.articles
      .mockReturnValueOnce(throwError(() => new Error('offline')))
      .mockReturnValueOnce(pending);
    seed().restoreEnabled(['a']);
    const fixture = TestBed.createComponent(NewsFeed);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const button = element.querySelector<HTMLButtonElement>('button.retry');

    expect(element.querySelector('[role=alert]')?.textContent).toContain('Something went wrong');
    expect(button?.querySelector('ng-icon[name="lucideRefreshCw"]')).not.toBeNull();
    button?.click();
    await fixture.whenStable();

    expect(element.querySelector('app-spinner')).not.toBeNull();
    expect(element.querySelector('button.retry')?.getAttribute('aria-disabled')).toBe('true');
    element.querySelector<HTMLButtonElement>('button.retry')?.click();
    TestBed.inject(NewsArticles).retry();
    expect(api.articles).toHaveBeenCalledTimes(2);
    pending.next({ articles: [...articles], sources: [] });
    pending.complete();
    await fixture.whenStable();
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

describe('news images', () => {
  const imaged = (id: string, sourceId: string, hour: number): NewsArticle => ({
    id,
    sourceId,
    title: `Story ${id}`,
    url: `https://example.com/${id}`,
    publishedAt: `2026-12-08T${String(hour).padStart(2, '0')}:00:00Z`,
    image: { url: `https://img.example.com/${id}.jpg`, width: 1600, height: 900 },
  });
  const mixed: readonly NewsArticle[] = [
    imaged('1', 'a', 20),
    { ...imaged('2', 'b', 19), image: undefined },
    imaged('3', 'b', 18),
    imaged('4', 'a', 17),
    imaged('5', 'a', 16),
    imaged('6', 'b', 15),
    imaged('7', 'b', 14),
    imaged('8', 'a', 13),
  ].map(({ image, ...rest }) => (image ? { ...rest, image } : rest));

  function respond(list: readonly NewsArticle[]): void {
    api.articles.mockImplementation(respondWith(list));
  }

  async function dashboard(): Promise<{ element: HTMLElement; detect: () => Promise<void> }> {
    const fixture = TestBed.createComponent(NewsFeed);
    fixture.componentRef.setInput('limit', 4);
    fixture.componentRef.setInput('imagesOnly', true);
    await fixture.whenStable();

    return {
      element: fixture.nativeElement as HTMLElement,
      detect: async () => {
        fixture.detectChanges();
        await fixture.whenStable();
      },
    };
  }

  const titles = (element: HTMLElement) =>
    [...element.querySelectorAll('h3 a')].map((link) => link.firstChild?.textContent);

  const loading = (element: HTMLElement) =>
    [...element.querySelectorAll('article')].map((card) => {
      const image = card.querySelector('img');

      return image && `${image.getAttribute('loading')}/${image.getAttribute('fetchpriority')}`;
    });

  it('shows only image articles on the dashboard, filtered before the limit, newest first', async () => {
    respond(mixed);
    seed().restoreEnabled(['a', 'b']);
    const { element } = await dashboard();
    const image = element.querySelector('article img');

    expect(titles(element)).toEqual(['Story 1', 'Story 3', 'Story 4', 'Story 5']);
    expect(image?.getAttribute('alt')).toBe('');
    expect(image?.getAttribute('referrerpolicy')).toBe('no-referrer');
  });

  it('loads every dashboard image lazily, since the section sits below the weather', async () => {
    respond(mixed);
    seed().restoreEnabled(['a', 'b']);
    const { element } = await dashboard();
    const image = element.querySelector('article img');

    expect(loading(element)).toEqual(Array(4).fill('lazy/null'));
    expect(image?.getAttribute('decoding')).toBe('async');
    // A request starts once src is set, so lazy loading must already be in place by then.
    expect(image?.getAttributeNames().indexOf('loading')).toBeLessThan(
      image?.getAttributeNames().indexOf('src') ?? -1,
    );
  });

  it('loads the first News page row eagerly, the first card at high priority, the rest lazily', async () => {
    respond(mixed);
    seed().restoreEnabled(['a', 'b']);
    const fixture = TestBed.createComponent(NewsFeed);
    fixture.componentRef.setInput('showHeading', false);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(loading(element)).toEqual([
      'eager/high',
      null,
      'eager/null',
      'lazy/null',
      'lazy/null',
      'lazy/null',
      'lazy/null',
      'lazy/null',
    ]);
    expect(element.querySelector('article img')?.getAttribute('decoding')).toBe('async');
  });

  it('lays the dashboard cards out as one uniform grid with an arrow to the News page', async () => {
    respond(mixed);
    seed().restoreEnabled(['a', 'b']);
    const { element } = await dashboard();
    const shortcut = element.querySelector('.title a.all');
    const headline = element.querySelector('h3 a');

    expect(element.querySelector('ul.grid.uniform')?.children).toHaveLength(4);
    expect(element.querySelector('ul.natural')).toBeNull();
    expect(element.querySelectorAll('app-news-card.uniform')).toHaveLength(4);
    expect(shortcut?.getAttribute('href')).toBe('/news');
    expect(shortcut?.getAttribute('aria-label')).toBe('All news');
    expect(shortcut?.textContent?.trim()).toBe('');
    expect(shortcut?.querySelector('ng-icon')?.getAttribute('aria-hidden')).toBe('true');
    expect(headline?.textContent).toContain('Story 1');
    expect(element.querySelector('.media img')?.getAttribute('width')).toBe('1600');
  });

  it('replaces a failed image with the next eligible article without requesting it again', async () => {
    respond(mixed);
    seed().restoreEnabled(['a', 'b']);
    const { element, detect } = await dashboard();

    element.querySelector('img')?.dispatchEvent(new Event('error'));
    await detect();

    expect(titles(element)).toEqual(['Story 3', 'Story 4', 'Story 5', 'Story 6']);
    expect(element.querySelector('img[src="https://img.example.com/1.jpg"]')).toBeNull();
  });

  it('respects the source filter on the dashboard', async () => {
    respond(mixed);
    const sources = seed();
    sources.restoreEnabled(['a', 'b']);
    const { element, detect } = await dashboard();

    sources.selectFilter('a');
    await detect();

    expect(titles(element)).toEqual(['Story 1', 'Story 4', 'Story 5', 'Story 8']);
  });

  it('derives dashboard filters from all usable images before the card limit', async () => {
    respond([
      imaged('1', 'a', 20),
      imaged('4', 'a', 17),
      imaged('5', 'a', 16),
      imaged('8', 'a', 13),
      imaged('6', 'b', 12),
    ]);
    const sources = seed();
    sources.restoreEnabled(['a', 'b']);
    const { element, detect } = await dashboard();

    expect(titles(element)).toEqual(['Story 1', 'Story 4', 'Story 5', 'Story 8']);
    expect(element.querySelector('app-segmented-control')?.textContent).toContain('Example B');
    sources.selectFilter('b');
    await detect();
    expect(titles(element)).toEqual(['Story 6']);
  });

  it('falls back to All when the selected source loses its last usable image', async () => {
    respond([imaged('1', 'a', 20), imaged('3', 'b', 18)]);
    const sources = seed();
    sources.restoreEnabled(['a', 'b']);
    const { element, detect } = await dashboard();
    sources.selectFilter('b');
    await detect();
    expect(titles(element)).toEqual(['Story 3']);

    element.querySelector('img')?.dispatchEvent(new Event('error'));
    await detect();
    expect(titles(element)).toEqual(['Story 1']);
    expect(element.querySelector('app-segmented-control')?.textContent).not.toContain('Example B');
    expect(element.querySelector<HTMLInputElement>('input[value="all"]')?.checked).toBe(true);
  });

  it('keeps text-only sources on the News page while omitting them from dashboard filters', async () => {
    respond([imaged('1', 'a', 20), ...articles.filter((article) => article.sourceId === 'b')]);
    seed().restoreEnabled(['a', 'b']);
    const { element } = await dashboard();
    expect(element.querySelector('app-segmented-control')?.textContent).not.toContain('Example B');
    expect(element.querySelector('app-segmented-control')?.textContent).toContain('All');

    const page = TestBed.createComponent(NewsFeed);
    await page.whenStable();
    expect(
      (page.nativeElement as HTMLElement).querySelector('app-segmented-control')?.textContent,
    ).toContain('Example B');
    expect((page.nativeElement as HTMLElement).textContent).toContain('Headline B');
  });

  it('updates dashboard filters after refresh, language and preference changes', async () => {
    respond([imaged('1', 'a', 20), ...articles.filter((article) => article.sourceId === 'b')]);
    const sources = seed();
    sources.restoreEnabled(['a', 'b']);
    const { element, detect } = await dashboard();
    expect(element.querySelector('app-segmented-control')?.textContent).not.toContain('Example B');

    respond([imaged('1', 'a', 20), imaged('3', 'b', 18)]);
    TestBed.inject(NewsArticles).retry();
    await detect();
    expect(element.querySelector('app-segmented-control')?.textContent).toContain('Example B');

    TestBed.inject(LanguageService).setLanguage('hu');
    await detect();
    expect(element.querySelector('app-segmented-control')?.textContent).toContain('Összes');
    sources.setEnabled('b', false);
    await detect();
    expect(element.querySelector('app-segmented-control')?.textContent).not.toContain('Example B');
  });

  it('hides the dashboard section when no article has a displayable image', async () => {
    respond(articles);
    seed().restoreEnabled(['a', 'b']);
    const { element } = await dashboard();

    expect(element.querySelector('section')).toBeNull();
    expect(element.textContent?.trim()).toBe('');
  });

  it('hides the dashboard section after its last image fails', async () => {
    respond([imaged('1', 'a', 20)]);
    seed().restoreEnabled(['a']);
    const { element, detect } = await dashboard();

    element.querySelector('img')?.dispatchEvent(new Event('error'));
    await detect();
    expect(element.querySelector('section')).toBeNull();
  });

  it('keeps the dashboard error state visible when nothing loaded', async () => {
    api.articles.mockReturnValue(throwError(() => new Error('offline')));
    seed().restoreEnabled(['a']);
    const { element } = await dashboard();

    expect(element.querySelector('app-panel-status')).not.toBeNull();
    expect(element.querySelector('.retry')).not.toBeNull();
  });

  it('shows every article on the News page, falling back to text-only when an image fails', async () => {
    respond(mixed);
    seed().restoreEnabled(['a', 'b']);
    const fixture = TestBed.createComponent(NewsFeed);
    fixture.componentRef.setInput('showHeading', false);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelectorAll('article')).toHaveLength(8);
    expect(element.querySelectorAll('article img')).toHaveLength(7);
    expect(element.querySelector('a.all')).toBeNull();
    expect(element.querySelector('ul.grid.natural')).not.toBeNull();
    expect(element.querySelector('app-news-card.uniform')).toBeNull();
    expect(titles(element)).toEqual([1, 2, 3, 4, 5, 6, 7, 8].map((id) => `Story ${id}`));
    expect(element.querySelectorAll('article')[1]?.querySelector('.media')).toBeNull();

    element.querySelector('img')?.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(element.querySelectorAll('article')).toHaveLength(8);
    expect(element.querySelectorAll('article img')).toHaveLength(6);
    expect(element.querySelector('article')?.querySelector('.media')).toBeNull();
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

  it.each([
    ['en' as const, 'Latest news'],
    ['hu' as const, 'Legfrissebb hírek'],
  ])('keeps the heading levels in sequence in %s', async (language, label) => {
    TestBed.overrideProvider(ActivatedRoute, { useValue: { paramMap: of(convertToParamMap({})) } });
    seed().restoreEnabled(['a', 'b']);
    TestBed.inject(LanguageService).setLanguage(language);
    const fixture = TestBed.createComponent(NewsPage);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const headings = [...element.querySelectorAll('h1, h2, h3')];
    const levels = headings.map((heading) => Number(heading.tagName.slice(1)));

    // Each heading is at most one level deeper than the one before it: no level is skipped.
    expect(levels[0]).toBe(1);
    levels.slice(1).forEach((level, index) => {
      expect(level - (levels[index] ?? 0)).toBeLessThanOrEqual(1);
    });

    const latest = element.querySelector('h2');
    const filter = element.querySelector('app-segmented-control');
    const firstArticleTitle = element.querySelector('h3');

    expect(latest?.textContent?.trim()).toBe(label);
    expect(latest?.classList.contains('visually-hidden')).toBe(true);
    expect(latest?.id).toBe('news-latest-heading');
    // The heading follows the source filters and precedes the article list.
    expect(
      filter && latest && filter.compareDocumentPosition(latest) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      latest &&
        firstArticleTitle &&
        latest.compareDocumentPosition(firstArticleTitle) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(element.querySelector('section')?.getAttribute('aria-labelledby')).toBe(
      'news-latest-heading',
    );
  });
});
