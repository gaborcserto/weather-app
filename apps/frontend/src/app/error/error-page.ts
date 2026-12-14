import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  InjectionToken,
  afterNextRender,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute } from '@angular/router';
import { map } from 'rxjs';

import { LanguageService } from '../language.service';
import { ErrorMessage } from './error-message';
import { ERROR_STATES, errorKind } from './error-states';

interface ReloadableView {
  readonly history: Pick<History, 'replaceState'>;
  readonly location: Pick<Location, 'href' | 'reload'>;
}

// The `browserUrl` redirect stores the error page's URL in history state, which the router restores
// on a plain reload; clearing it makes the reload retry the requested route.
export function reloadRequestedAddress(view: ReloadableView): void {
  view.history.replaceState(null, '', view.location.href);
  view.location.reload();
}

export const PAGE_RELOAD = new InjectionToken<() => void>('PAGE_RELOAD', {
  factory: () => {
    const view = inject(DOCUMENT).defaultView;

    return () => {
      if (view) {
        reloadRequestedAddress(view);
      }
    };
  },
});

@Component({
  selector: 'app-error-page',
  imports: [ErrorMessage],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './error-page.html',
  styleUrl: './error-page.scss',
})
export class ErrorPage {
  private readonly locale = inject(LanguageService);
  readonly state = toSignal(
    inject(ActivatedRoute).paramMap.pipe(
      map((params) => ERROR_STATES[errorKind(params.get('kind'))]),
    ),
    { initialValue: ERROR_STATES['not-found'] },
  );
  /** Set once a reload starts, so repeated activation cannot queue further reloads. */
  readonly retrying = signal(false);

  private readonly reloadPage = inject(PAGE_RELOAD);
  private readonly message = viewChild.required(ErrorMessage);

  constructor() {
    const title = inject(Title);

    effect(() => {
      const page = this.locale.text()[this.state().title];

      title.setTitle(this.locale.format('pageTitle', { page }));
    });
    // Moves focus to the explanation, as the page replaces whatever had focus before.
    afterNextRender(() => this.message().focus());
  }

  retry(): void {
    if (this.retrying()) {
      return;
    }

    this.retrying.set(true);
    this.reloadPage();
  }
}
