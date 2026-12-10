import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { map } from 'rxjs';

import { LanguageService } from '../language.service';
import { NewsFeed } from './news';
import { NewsCatalog } from './news-catalog';
import { NewsSourceManager } from './news-source-manager';
import { NewsSources } from './news-sources';

@Component({
  selector: 'app-news-page',
  imports: [NewsFeed, NewsSourceManager],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<h1>{{ locale.text().news }}</h1>
    @if (sourceId() && catalog.status() === 'ready' && !requestedSource()) {
      <section class="notice">
        <p>{{ locale.text().newsSourceUnavailable }}</p>
      </section>
    }
    @if (sources.enabledSources().length) {
      <app-news-feed [showHeading]="false" />
    } @else if (catalog.status() === 'ready') {
      <!-- While the catalog loads or fails, the source list below shows that state. -->
      <section class="notice">
        <p>{{ locale.text().newsNoneEnabled }}</p>
      </section>
    }
    <section aria-labelledby="news-sources-heading">
      <h2 id="news-sources-heading">{{ locale.text().newsSources }}</h2>
      <app-news-source-manager />
    </section>`,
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
    // A source-specific address selects that filter; an unavailable source resolves to a valid one.
    this.params.pipe(takeUntilDestroyed()).subscribe((id) => {
      if (id) {
        this.sources.selectFilter(id);
      }
    });
  }
}
