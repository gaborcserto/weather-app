import { ChangeDetectionStrategy, Component, computed, effect, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';

import { MessageKey } from './i18n/messages.en';
import { LanguageService } from './language.service';

export type ErrorKind = 'not-found' | 'unexpected' | 'unavailable' | 'offline';

interface ErrorCopy {
  readonly heading: MessageKey;
  readonly text: MessageKey;
}

const COPY: Readonly<Record<ErrorKind, ErrorCopy>> = {
  'not-found': { heading: 'notFound', text: 'notFoundText' },
  unexpected: { heading: 'unexpected', text: 'unexpectedText' },
  unavailable: { heading: 'service', text: 'serviceText' },
  offline: { heading: 'offline', text: 'offlineText' },
};

/** Accepts the readable kinds and their HTTP-style aliases; anything else is "not found". */
export function errorKind(value: string | null): ErrorKind {
  switch (value) {
    case 'unexpected':
    case '500':
      return 'unexpected';
    case 'unavailable':
    case '503':
      return 'unavailable';
    case 'offline':
      return 'offline';
    default:
      return 'not-found';
  }
}

/**
 * Full-page errors outside the shell. The illustration is the page's own decorative art (not a
 * weather condition), and only recoverable kinds offer a reload.
 */
@Component({
  selector: 'app-error-page',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './error-page.html',
  styleUrl: './error-page.scss',
})
export class ErrorPage {
  readonly locale = inject(LanguageService);
  readonly kind = toSignal(
    inject(ActivatedRoute).paramMap.pipe(map((params) => errorKind(params.get('kind')))),
    { initialValue: 'not-found' as ErrorKind },
  );
  readonly heading = computed(() => this.locale.text()[COPY[this.kind()].heading]);
  readonly text = computed(() => this.locale.text()[COPY[this.kind()].text]);
  readonly recoverable = computed(() => this.kind() !== 'not-found');

  constructor() {
    const title = inject(Title);

    effect(() => title.setTitle(this.locale.format('pageTitle', { page: this.heading() })));
  }

  reload(): void {
    location.reload();
  }
}
