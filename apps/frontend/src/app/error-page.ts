import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { LanguageService } from './language.service';

@Component({
  selector: 'app-error-page',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<main>
    <p>Weather App</p>
    <img [src]="illustration" alt="" width="144" height="144" />
    <h1>{{ heading }}</h1>
    <p>{{ locale.text().recovery }}</p>
    <a routerLink="/">{{ locale.text().home }}</a>
  </main>`,
  styles: [
    `
      main {
        min-height: 100vh;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        text-align: center;
        padding: 2rem;
      }
      h1 {
        font-size: clamp(2rem, 5vw, 3rem);
      }
      a {
        color: var(--color-accent);
        padding: 1rem;
      }
    `,
  ],
})
export class ErrorPage {
  readonly locale = inject(LanguageService);
  private readonly route = inject(ActivatedRoute);

  get illustration(): string {
    switch (this.route.snapshot.paramMap.get('kind')) {
      case '500':
        return '/weather-icons/thunderstorms.svg';
      case '503':
        return '/weather-icons/overcast.svg';
      case 'offline':
        return '/weather-icons/wind.svg';
      default:
        return '/weather-icons/fog.svg';
    }
  }

  get heading(): string {
    switch (this.route.snapshot.paramMap.get('kind')) {
      case '500':
        return this.locale.text().unexpected;
      case '503':
        return this.locale.text().service;
      case 'offline':
        return this.locale.text().offline;
      default:
        return this.locale.text().notFound;
    }
  }
}
