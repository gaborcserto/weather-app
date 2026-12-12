import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { LanguageService } from '../language.service';
import { ErrorIllustration } from './error-illustration';
import { ErrorState } from './error-states';

/**
 * The artwork, explanation and recovery actions of one error state: the full error page shows it
 * on its own, and the dashboard in place of its sections when the Gateway cannot be reached.
 */
@Component({
  selector: 'app-error-message',
  imports: [ErrorIllustration, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './error-message.html',
  styleUrl: './error-message.scss',
})
export class ErrorMessage {
  readonly locale = inject(LanguageService);
  readonly state = input.required<ErrorState>();
  /** Disables Try again while a retry is under way. */
  readonly retrying = input(false);
  /** False where the message already stands in for the dashboard, so linking to it is pointless. */
  readonly home = input(true);
  readonly retry = output();
  readonly heading = computed(() => this.locale.text()[this.state().heading]);
  readonly codeLabel = computed(() => {
    const code = this.state().code;

    return code === null ? null : this.locale.format('errorCode', { code });
  });

  private readonly title = viewChild.required<ElementRef<HTMLElement>>('title');

  /** Moves focus to the explanation, for a message that replaces whatever had focus. */
  focus(): void {
    this.title().nativeElement.focus({ preventScroll: true });
  }
}
