import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideArrowRight } from '@ng-icons/lucide';

import type { NewsArticle } from '@weather-news/contracts';

import { LanguageService } from '../language.service';
import { PanelState, PanelStatus } from '../shared/panel-status/panel-status';
import { SegmentedControl } from '../shared/segmented-control/segmented-control';
import { MasonryGrid } from './masonry-grid';
import { NewsArticles } from './news-articles';
import { NewsCard, type NewsCardArticle, type NewsImageLoading } from './news-card';
import { NewsCatalog } from './news-catalog';
import { NewsImageFailures } from './news-image-failures';
import { NewsFilter, NewsSources } from './news-sources';

/** Cards in the first row of the widest News page grid (see news.scss). */
const PAGE_FIRST_ROW = 3;

/**
 * Headlines for enabled sources with the shared source selector. The dashboard variant hides the
 * whole section when no source is enabled, shows only articles with a displayable image and hides
 * itself when there are none; the News page shows every article and its own guidance instead.
 */
@Component({
  selector: 'app-news-feed',
  imports: [MasonryGrid, NewsCard, NgIcon, PanelStatus, RouterLink, SegmentedControl],
  providers: [provideIcons({ lucideArrowRight })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './news.html',
  styleUrl: './news.scss',
})
export class NewsFeed {
  readonly locale = inject(LanguageService);
  readonly sources = inject(NewsSources);
  readonly news = inject(NewsArticles);
  readonly catalog = inject(NewsCatalog);
  readonly imageFailures = inject(NewsImageFailures);
  readonly showHeading = input(true);
  readonly pageHeading = input(false);
  /** Maximum headlines shown; the dashboard shows a short selection. */
  readonly limit = input<number | null>(null);
  /**
   * Shows only articles whose image is displayable, applied before the limit so that a failed
   * image is replaced by the next eligible article. This is the dashboard variant: one row of
   * equal cards, with an arrow beside the heading that opens the News page.
   */
  readonly imagesOnly = input(false);

  private readonly enabledNames = computed(
    () => new Map(this.sources.enabledSources().map((source) => [source.id, source.name])),
  );

  /** Articles eligible for display from every followed source, before the source filter. */
  private readonly eligible = computed(() => {
    const names = this.enabledNames();
    const followed = this.news.current().articles.filter((article) => names.has(article.sourceId));

    return this.imagesOnly() ? followed.filter((article) => this.image(article)) : followed;
  });

  /**
   * The dashboard hides the section once headlines arrived but none has a displayable image;
   * loading and error states stay visible.
   */
  readonly hidden = computed(() => {
    const { status, articles } = this.news.current();

    return (
      this.imagesOnly() &&
      (status === 'ready' || articles.length > 0) &&
      this.eligible().length === 0
    );
  });

  /** Followed sources exist but the catalog that resolves them is still loading or failed. */
  readonly catalogState = computed<PanelState | null>(() => {
    if (this.sources.enabledIds().length === 0) {
      return null;
    }

    switch (this.catalog.status()) {
      case 'loading':
      case 'idle':
        return 'loading';
      case 'error':
        return this.sources.catalog().length ? null : 'error';
      default:
        return null;
    }
  });

  /** Request state for the headlines: none once fresh headlines are shown. */
  readonly articleState = computed<PanelState | null>(() => {
    const { status, articles, refreshing } = this.news.current();

    if (status === 'loading' || refreshing) {
      return 'loading';
    }

    if (status === 'error') {
      return articles.length ? 'stale' : 'error';
    }

    return null;
  });

  readonly articleMessage = computed(() => {
    const text = this.locale.text();

    switch (this.articleState()) {
      case 'loading':
        return text.newsLoading;
      case 'stale':
        return text.newsStale;
      default:
        return text.newsError;
    }
  });

  /** Followed sources the last response reported as unavailable, by name. */
  readonly failedSources = computed(() => {
    const names = this.enabledNames();
    const failed = this.news
      .current()
      .outcomes.filter((outcome) => outcome.status === 'unavailable' && names.has(outcome.sourceId))
      .map((outcome) => names.get(outcome.sourceId) ?? outcome.sourceId);

    return failed.length
      ? this.locale.format('newsSourcesFailed', {
          names: new Intl.ListFormat(this.locale.language(), { type: 'conjunction' }).format(
            failed,
          ),
        })
      : null;
  });

  readonly filterOptions = computed(() => {
    const enabled = this.sources.enabledSources();
    const eligibleIds = new Set(this.eligible().map((article) => article.sourceId));
    const available = this.imagesOnly()
      ? enabled.filter((source) => eligibleIds.has(source.id))
      : enabled;

    return (this.imagesOnly() ? available.length > 0 : available.length > 1)
      ? [
          { value: 'all' as NewsFilter, label: this.locale.text().newsAll },
          ...available.map((source) => ({ value: source.id as NewsFilter, label: source.name })),
        ]
      : [];
  });

  /** Resolve the dashboard selection against its image-bearing sources, without changing the page filter. */
  readonly activeFilter = computed(() => {
    const filter = this.sources.activeFilter();

    if (
      filter &&
      filter !== 'all' &&
      this.imagesOnly() &&
      !this.eligible().some((article) => article.sourceId === filter)
    ) {
      return 'all';
    }

    return filter;
  });

  /** Eligible articles for the active filter, newest first as delivered, up to the limit. */
  readonly articles = computed((): NewsCardArticle[] => {
    const filter = this.activeFilter();
    const names = this.enabledNames();
    const formatter = new Intl.DateTimeFormat(this.locale.language(), {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
    const visible = this.eligible().filter(
      (article) => filter === 'all' || article.sourceId === filter,
    );
    const limit = this.limit();

    return (limit === null ? visible : visible.slice(0, limit)).map((article) => ({
      id: article.id,
      title: article.title,
      url: article.url,
      source: names.get(article.sourceId) ?? article.sourceId,
      publishedAt: article.publishedAt,
      published: article.publishedAt ? formatter.format(new Date(article.publishedAt)) : null,
      image: this.image(article),
    }));
  });

  /**
   * News page image loading by card position. The first row of the widest grid is above the fold
   * and holds the largest contentful paint, so it loads eagerly; only the first card is fetched at
   * high priority, because on one column the other two are below the fold. Later cards load
   * lazily. Dashboard cards sit below the weather and keep the lazy default.
   */
  pageImageLoading(index: number): NewsImageLoading {
    if (index === 0) {
      return 'priority';
    }

    return index < PAGE_FIRST_ROW ? 'eager' : 'lazy';
  }

  /** Displayable image metadata: none when absent or when it already failed to load. */
  private image(article: NewsArticle): NewsCardArticle['image'] {
    return article.image && !this.imageFailures.urls().has(article.image.url)
      ? article.image
      : null;
  }
}
