import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCloudSun, lucideHeart, lucideNewspaper, lucideChevronRight } from '@ng-icons/lucide';
import { map } from 'rxjs';

import { LanguageService } from '../language.service';

export interface NavigationItem {
  id: 'weather' | 'favorites' | 'news';
  path: string;
  label: string;
  icon: string;
  preview: boolean;
}

@Component({
  selector: 'app-navigation-menu',
  imports: [NgIcon],
  providers: [provideIcons({ lucideCloudSun, lucideHeart, lucideNewspaper, lucideChevronRight })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './navigation-menu.html',
  styleUrl: './navigation-menu.scss',
})
export class NavigationMenu {
  readonly locale = inject(LanguageService);
  private readonly router = inject(Router);
  readonly currentUrl = toSignal(this.router.events.pipe(map(() => this.router.url)), {
    initialValue: this.router.url,
  });
  readonly currentPath = computed(
    () => '/' + this.router.parseUrl(this.currentUrl()).root.toString(),
  );
  readonly selected = input('');
  readonly activate = output<NavigationItem>();
  readonly items = computed<readonly NavigationItem[]>(() => [
    {
      id: 'weather',
      path: '/',
      label: this.locale.text().dashboard,
      icon: 'lucideCloudSun',
      preview: false,
    },
    {
      id: 'favorites',
      path: '/favorites',
      label: this.locale.text().favorites,
      icon: 'lucideHeart',
      preview: true,
    },
    {
      id: 'news',
      path: '/news',
      label: this.locale.text().news,
      icon: 'lucideNewspaper',
      preview: true,
    },
  ]);
}
