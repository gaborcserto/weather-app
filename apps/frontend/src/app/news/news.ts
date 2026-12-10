import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

import { LanguageService } from '../language.service';
import { PanelState, PanelStatus } from '../shared/panel-status/panel-status';
import { SegmentedControl } from '../shared/segmented-control/segmented-control';
import { NewsArticles } from './news-articles';
import { NewsCatalog } from './news-catalog';
import { NewsFilter, NewsSources } from './news-sources';

/**
 * Headlines for enabled sources with the shared source selector. The dashboard variant hides the
 * whole section when no source is enabled; the News page shows its own guidance instead.
 */
@Component({
  selector: 'app-news-feed',
  imports: [PanelStatus, SegmentedControl],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './news.html',
  styleUrl: './news.scss',
})
export class NewsFeed {
  readonly locale = inject(LanguageService);
  readonly sources = inject(NewsSources);
  readonly news = inject(NewsArticles);
  readonly catalog = inject(NewsCatalog);
  readonly showHeading = input(true);
  readonly pageHeading = input(false);
  /** Maximum headlines shown; the dashboard shows a short selection. */
  readonly limit = input<number | null>(null);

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
    const { status, articles } = this.news.current();

    if (status === 'loading') {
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
    const names = new Map(this.sources.enabledSources().map((source) => [source.id, source.name]));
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

    return enabled.length > 1
      ? [
          { value: 'all' as NewsFilter, label: this.locale.text().newsAll },
          ...enabled.map((source) => ({ value: source.id as NewsFilter, label: source.name })),
        ]
      : [];
  });

  readonly articles = computed(() => {
    const filter = this.sources.activeFilter();
    const names = new Map(this.sources.enabledSources().map((source) => [source.id, source.name]));
    const formatter = new Intl.DateTimeFormat(this.locale.language(), {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
    const visible = this.news
      .current()
      .articles.filter((article) =>
        filter === 'all' ? names.has(article.sourceId) : article.sourceId === filter,
      );
    const limit = this.limit();

    return (limit === null ? visible : visible.slice(0, limit)).map((article) => ({
      ...article,
      source: names.get(article.sourceId) ?? article.sourceId,
      published: article.publishedAt ? formatter.format(new Date(article.publishedAt)) : null,
    }));
  });
}
