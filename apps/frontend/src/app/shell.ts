import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { Language, LanguageService } from './language.service';
import { ThemePreference, ThemeService } from './theme.service';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet],
  selector: 'app-shell',
  styleUrl: './shell.scss',
  templateUrl: './shell.html',
})
export class Shell {
  readonly locale = inject(LanguageService);
  readonly theme = inject(ThemeService);

  setLanguage(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;

    if (value === 'hu' || value === 'en') {
      this.locale.setLanguage(value as Language);
    }
  }

  setTheme(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;

    if (value === 'system' || value === 'light' || value === 'dark') {
      this.theme.setPreference(value as ThemePreference);
    }
  }
}
