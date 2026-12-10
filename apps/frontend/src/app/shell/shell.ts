import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCloudSun } from '@ng-icons/lucide';

import { Connectivity } from '../core/connectivity';
import { LanguageMenu } from '../header/language-menu';
import { ThemeToggle } from '../header/theme-toggle';
import { LanguageService } from '../language.service';
import { LocationSearch } from '../location/location-search';
import { NavigationDrawer } from '../navigation/navigation-drawer';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, NgIcon, LanguageMenu, LocationSearch, ThemeToggle, NavigationDrawer],
  providers: [provideIcons({ lucideCloudSun })],
  selector: 'app-shell',
  styleUrl: './shell.scss',
  templateUrl: './shell.html',
})
export class Shell {
  readonly currentYear = new Date().getFullYear();
  private readonly sentinel = viewChild.required<ElementRef<HTMLElement>>('headerSentinel');
  private readonly destroyRef = inject(DestroyRef);
  readonly drawer = viewChild(NavigationDrawer);
  private readonly languageMenu = viewChild.required(LanguageMenu);
  readonly scrolled = signal(false);
  readonly locale = inject(LanguageService);
  readonly connectivity = inject(Connectivity);

  openDrawer(button: HTMLButtonElement): void {
    this.languageMenu().close(false);
    this.drawer()?.open(button);
  }

  constructor() {
    afterNextRender(() => {
      if (typeof IntersectionObserver === 'undefined') {
        return;
      }

      const observer = new IntersectionObserver(([entry]) => {
        if (entry) {
          this.scrolled.set(!entry.isIntersecting);
        }
      });

      observer.observe(this.sentinel().nativeElement);
      this.destroyRef.onDestroy(() => observer.disconnect());
    });
  }
}
