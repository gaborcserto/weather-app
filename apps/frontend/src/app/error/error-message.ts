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
  readonly retrying = input(false);
  readonly home = input(true);
  readonly retry = output();
  readonly heading = computed(() => this.locale.text()[this.state().heading]);
  readonly codeLabel = computed(() => {
    const code = this.state().code;

    return code === null ? null : this.locale.format('errorCode', { code });
  });

  private readonly title = viewChild.required<ElementRef<HTMLElement>>('title');

  focus(): void {
    this.title().nativeElement.focus({ preventScroll: true });
  }
}
