import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

import type { NewsSourceRegion } from '@weather-news/contracts';

import { MessageKey } from '../i18n/messages.en';
import { LanguageService } from '../language.service';
import { PanelStatus } from '../shared/panel-status/panel-status';
import { NewsCatalog } from './news-catalog';
import { NewsSources } from './news-sources';

const REGION_LABELS: Readonly<Record<NewsSourceRegion, MessageKey>> = {
  domestic: 'newsRegionDomestic',
  european: 'newsRegionEuropean',
  global: 'newsRegionGlobal',
};

/** Enables or disables available sources, grouped by the catalog's region metadata. */
@Component({
  selector: 'app-news-source-manager',
  imports: [PanelStatus],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './news-source-manager.html',
  styleUrl: './news-source-manager.scss',
})
export class NewsSourceManager {
  readonly locale = inject(LanguageService);
  readonly sources = inject(NewsSources);
  readonly catalog = inject(NewsCatalog);
  readonly compact = input(false);
  readonly groups = computed(() =>
    this.sources.groups().map((group) => ({
      ...group,
      label: this.locale.text()[REGION_LABELS[group.region]],
    })),
  );

  constructor() {
    this.catalog.require();
  }

  toggle(id: string, event: Event): void {
    if (event.target instanceof HTMLInputElement) {
      this.sources.setEnabled(id, event.target.checked);
      // The store may refuse an addition beyond the limit; keep the checkbox truthful.
      event.target.checked = this.sources.isEnabled(id);
    }
  }
}
