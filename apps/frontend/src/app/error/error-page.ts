import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  InjectionToken,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';

import { LanguageService } from '../language.service';
import { ErrorIllustration } from './error-illustration';
import { ERROR_STATES, errorKind } from './error-states';

interface ReloadableView {
  readonly history: Pick<History, 'replaceState'>;
  readonly location: Pick<Location, 'href' | 'reload'>;
}

/**
 * Reloads the address shown in the address bar, keeping persisted preferences. A failed navigation
 * keeps the requested URL there, but the `browserUrl` redirect also stores the error page's URL in
 * the history entry's state, and the router restores that on a plain reload. Clearing the state
 * first makes the reload retry the original route.
 */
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

/**
 * Full-page errors outside the shell. The kind comes from the route; the state table chooses the
 * artwork, copy and recovery actions. No error details are displayed.
 */
@Component({
  selector: 'app-error-page',
  imports: [ErrorIllustration, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './error-page.html',
  styleUrl: './error-page.scss',
})
export class ErrorPage {
  readonly locale = inject(LanguageService);
  readonly state = toSignal(
    inject(ActivatedRoute).paramMap.pipe(
      map((params) => ERROR_STATES[errorKind(params.get('kind'))]),
    ),
    { initialValue: ERROR_STATES['not-found'] },
  );
  readonly heading = computed(() => this.locale.text()[this.state().heading]);
  readonly codeLabel = computed(() => {
    const code = this.state().code;

    return code === null ? null : this.locale.format('errorCode', { code });
  });
  /** Set once a reload starts, so repeated activation cannot queue further reloads. */
  readonly retrying = signal(false);

  private readonly reloadPage = inject(PAGE_RELOAD);
  private readonly headingElement = viewChild.required<ElementRef<HTMLElement>>('title');

  constructor() {
    const title = inject(Title);

    effect(() => {
      const page = this.locale.text()[this.state().title];

      title.setTitle(this.locale.format('pageTitle', { page }));
    });
    // Moves focus to the explanation, as the page replaces whatever had focus before.
    afterNextRender(() => this.headingElement().nativeElement.focus({ preventScroll: true }));
  }

  retry(): void {
    if (this.retrying()) {
      return;
    }

    this.retrying.set(true);
    this.reloadPage();
  }
}
