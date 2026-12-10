import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideMoon, lucideSun } from '@ng-icons/lucide';

import { LanguageService } from '../language.service';
import { ThemeService } from '../theme.service';

@Component({
  selector: 'app-theme-toggle',
  imports: [NgIcon],
  providers: [provideIcons({ lucideMoon, lucideSun })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<button
    type="button"
    class="header-icon"
    [attr.aria-label]="label()"
    [attr.title]="label()"
    (click)="toggle()"
  >
    @if (dark()) {
      <ng-icon name="lucideSun" aria-hidden="true" />
    } @else {
      <ng-icon name="lucideMoon" aria-hidden="true" />
    }
  </button>`,
  styleUrl: './theme-toggle.scss',
})
export class ThemeToggle {
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly locale = inject(LanguageService);
  private readonly theme = inject(ThemeService);
  private readonly systemDark = signal(false);

  constructor() {
    const media = this.document.defaultView?.matchMedia?.('(prefers-color-scheme: dark)');

    if (media) {
      this.systemDark.set(media.matches);
      const update = (event: MediaQueryListEvent) => this.systemDark.set(event.matches);
      media.addEventListener('change', update);
      this.destroyRef.onDestroy(() => media.removeEventListener('change', update));
    }
  }

  dark(): boolean {
    return (
      this.theme.preference() === 'dark' ||
      (this.theme.preference() === 'system' && this.systemDark())
    );
  }

  label(): string {
    return this.dark() ? this.locale.text().switchToLight : this.locale.text().switchToDark;
  }

  toggle(): void {
    this.theme.setPreference(this.dark() ? 'light' : 'dark');
  }
}
