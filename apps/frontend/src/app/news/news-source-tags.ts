import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';

import { LanguageService } from '../language.service';
import { PanelStatus } from '../shared/panel-status/panel-status';
import { NewsCatalog } from './news-catalog';
import { NewsSources } from './news-sources';

// At the limit, unselected tags stay focusable but announce that they cannot be added.
@Component({
  selector: 'app-news-source-tags',
  imports: [PanelStatus],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './news-source-tags.html',
  styleUrl: './news-source-tags.scss',
})
export class NewsSourceTags {
  readonly locale = inject(LanguageService);
  readonly sources = inject(NewsSources);
  readonly catalog = inject(NewsCatalog);
  readonly tags = computed(() => this.sources.groups().flatMap((group) => group.sources));

  constructor() {
    this.catalog.require();
  }

  blocked(id: string): boolean {
    return !this.sources.isEnabled(id) && this.sources.limitReached();
  }

  toggle(id: string): void {
    if (!this.blocked(id)) {
      this.sources.setEnabled(id, !this.sources.isEnabled(id));
    }
  }
}
