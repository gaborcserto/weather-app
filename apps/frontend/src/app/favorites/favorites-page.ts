import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { LanguageService } from '../language.service';
import { FavoritesManager } from './favorites-manager';

@Component({
  selector: 'app-favorites-page',
  imports: [FavoritesManager],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<h1>{{ locale.text().favorites }}</h1>
    <section [attr.aria-label]="locale.text().favoritesManage">
      <app-favorites-manager />
    </section>`,
  styleUrl: '../page/page.scss',
})
export class FavoritesPage {
  readonly locale = inject(LanguageService);
}
