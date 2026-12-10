import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { map } from 'rxjs';

import { LanguageService } from '../language.service';
import { PanelStatus } from '../shared/panel-status/panel-status';
import { NewsFeed } from './news';
import { NewsCatalog } from './news-catalog';
import { NewsSources } from './news-sources';

@Component({
  selector: 'app-news-page',
  imports: [NewsFeed, PanelStatus],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (sourceId() && catalog.status() === 'ready' && !requestedSource()) {
      <section class="notice">
        <p>{{ locale.text().newsSourceUnavailable }}</p>
      </section>
    }
    @if (sources.enabledSources().length) {
      <app-news-feed [showHeading]="false" [pageHeading]="true" />
    } @else if (catalog.status() === 'ready') {
      <section class="notice">
        <h1>{{ locale.text().news }}</h1>
        <p>{{ locale.text().newsNoneEnabled }}</p>
      </section>
    }
    @if (!sources.enabledSources().length && catalog.status() !== 'ready') {
      <section>
        <h1>{{ locale.text().news }}</h1>
        <app-panel-status
          [state]="catalog.status() === 'error' ? 'error' : 'loading'"
          [message]="
            catalog.status() === 'error'
              ? locale.text().newsCatalogError
              : locale.text().newsCatalogLoading
          "
        />
        @if (catalog.status() === 'error') {
          <button type="button" (click)="catalog.retry()">{{ locale.text().retry }}</button>
        }
      </section>
    }
  `,
  styleUrl: '../page/page.scss',
})
export class NewsPage {
  readonly locale = inject(LanguageService);
  readonly sources = inject(NewsSources);
  readonly catalog = inject(NewsCatalog);
  private readonly params = inject(ActivatedRoute).paramMap.pipe(
    map((params) => params.get('sourceId')),
  );
  readonly sourceId = toSignal(this.params, { initialValue: null });
  readonly requestedSource = computed(() =>
    this.sources.catalog().find((source) => source.id === this.sourceId()),
  );

  constructor() {
    this.catalog.require();
    // A source-specific address selects that filter; an unavailable source resolves to a valid one.
    this.params.pipe(takeUntilDestroyed()).subscribe((id) => {
      if (id) {
        this.sources.selectFilter(id);
      }
    });
  }
}
