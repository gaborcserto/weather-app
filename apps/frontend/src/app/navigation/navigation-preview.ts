import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';

import { FavoritesManager } from '../favorites/favorites-manager';
import { LanguageService } from '../language.service';
import { NewsSourceManager } from '../news/news-source-manager';
import { NavigationItem } from './navigation-menu';

/** Desktop contextual panel: compact management backed by the same state as the pages. */
@Component({
  selector: 'app-navigation-preview',
  imports: [FavoritesManager, NewsSourceManager],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './navigation-preview.html',
  styleUrl: './navigation-preview.scss',
})
export class NavigationPreview {
  readonly locale = inject(LanguageService);
  readonly item = input<NavigationItem>();
  readonly navigate = output<string>();
}
