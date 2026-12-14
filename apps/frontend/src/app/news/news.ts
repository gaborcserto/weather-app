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

const PAGE_FIRST_ROW = 3;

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
  readonly limit = input<number | null>(null);
  // Applied before the limit, so a failed image is replaced by the next eligible article.
  readonly imagesOnly = input(false);

  private readonly enabledNames = computed(
    () => new Map(this.sources.enabledSources().map((source) => [source.id, source.name])),
  );

  private readonly eligible = computed(() => {
    const names = this.enabledNames();
    const followed = this.news.current().articles.filter((article) => names.has(article.sourceId));

    return this.imagesOnly() ? followed.filter((article) => this.image(article)) : followed;
  });

  readonly hidden = computed(() => {
    const { status, articles } = this.news.current();

    return (
      this.imagesOnly() &&
      (status === 'ready' || articles.length > 0) &&
      this.eligible().length === 0
    );
  });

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

  // The first row of the widest grid holds the largest contentful paint, so it loads eagerly; only
  // the first card gets high priority, because on one column the others are below the fold.
  pageImageLoading(index: number): NewsImageLoading {
    if (index === 0) {
      return 'priority';
    }

    return index < PAGE_FIRST_ROW ? 'eager' : 'lazy';
  }

  private image(article: NewsArticle): NewsCardArticle['image'] {
    return article.image && !this.imageFailures.urls().has(article.image.url)
      ? article.image
      : null;
  }
}
