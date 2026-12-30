import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import { IsActiveMatchOptions, Router, isActive } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCloudSun, lucideHeart, lucideNewspaper } from '@ng-icons/lucide';

import { LanguageService } from '../language.service';

export interface NavigationItem {
  id: 'weather' | 'favorites' | 'news';
  path: string;
  label: string;
  icon: string;
}

const exactMatch: IsActiveMatchOptions = {
  paths: 'exact',
  queryParams: 'ignored',
  fragment: 'ignored',
  matrixParams: 'ignored',
};

/** Keeps a section active on its detail routes, such as `/news/:sourceId`. */
const sectionMatch: IsActiveMatchOptions = { ...exactMatch, paths: 'subset' };

const destinations = [
  { id: 'weather', path: '/', match: exactMatch },
  { id: 'favorites', path: '/favorites', match: exactMatch },
  { id: 'news', path: '/news', match: sectionMatch },
] as const;

@Component({
  selector: 'app-navigation-menu',
  imports: [NgIcon],
  providers: [provideIcons({ lucideCloudSun, lucideHeart, lucideNewspaper })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './navigation-menu.html',
  styleUrl: './navigation-menu.scss',
})
export class NavigationMenu {
  readonly locale = inject(LanguageService);
  private readonly router = inject(Router);
  /** Each destination's match is reactive to the router's last successful navigation. */
  private readonly matches = destinations.map((destination) => ({
    id: destination.id,
    matches: isActive(destination.path, this.router, destination.match),
  }));
  readonly activate = output<NavigationItem>();
  readonly items = computed<readonly NavigationItem[]>(() => [
    {
      id: 'weather',
      path: '/',
      label: this.locale.text().dashboard,
      icon: 'lucideCloudSun',
    },
    {
      id: 'favorites',
      path: '/favorites',
      label: this.locale.text().favorites,
      icon: 'lucideHeart',
    },
    {
      id: 'news',
      path: '/news',
      label: this.locale.text().news,
      icon: 'lucideNewspaper',
    },
  ]);
  /** The item for the route the router displays, or `null` on routes outside the menu. */
  readonly activeId = computed<NavigationItem['id'] | null>(
    () => this.matches.find((entry) => entry.matches())?.id ?? null,
  );
}
