import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideMapPinOff } from '@ng-icons/lucide';

import { MessageKey } from '../i18n/messages.en';
import { LanguageService } from '../language.service';
import { ModalDialog } from '../shared/modal/modal-dialog';
import { GeolocationFailure } from './current-location';

interface FailureContent {
  readonly title: MessageKey;
  readonly description: MessageKey;
  /** Whether asking again can succeed without the user changing anything outside the page. */
  readonly retry: boolean;
}

export const GEOLOCATION_FAILURES: Readonly<Record<GeolocationFailure, FailureContent>> = {
  unsupported: {
    title: 'geolocationUnsupportedTitle',
    description: 'geolocationUnsupported',
    retry: false,
  },
  insecure: {
    title: 'geolocationUnsupportedTitle',
    description: 'geolocationInsecure',
    retry: false,
  },
  denied: { title: 'geolocationDeniedTitle', description: 'geolocationDenied', retry: false },
  dismissed: {
    title: 'geolocationDismissedTitle',
    description: 'geolocationDismissed',
    retry: true,
  },
  unavailable: {
    title: 'geolocationUnavailableTitle',
    description: 'geolocationUnavailable',
    retry: true,
  },
  timeout: { title: 'geolocationUnavailableTitle', description: 'geolocationTimeout', retry: true },
  'not-found': {
    title: 'geolocationNotFoundTitle',
    description: 'geolocationNotFound',
    retry: false,
  },
  failed: { title: 'geolocationFailedTitle', description: 'geolocationFailed', retry: true },
  offline: { title: 'geolocationOfflineTitle', description: 'geolocationOffline', retry: true },
};

/**
 * Explains why the device location could not be used. Open while `failure` is set; the content of
 * the last failure stays during the exit transition. Retry is offered only when it can help.
 */
@Component({
  selector: 'app-geolocation-error-dialog',
  imports: [ModalDialog, NgIcon],
  providers: [provideIcons({ lucideMapPinOff })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './geolocation-error-dialog.html',
  styleUrl: './geolocation-error-dialog.scss',
})
export class GeolocationErrorDialog {
  readonly locale = inject(LanguageService);
  readonly failure = input.required<GeolocationFailure | null>();
  readonly retry = output<void>();
  readonly dismiss = output<void>();

  /** The failure being shown, kept after `failure` clears so the closing dialog keeps its text. */
  private readonly shown = linkedSignal<GeolocationFailure | null, GeolocationFailure>({
    source: this.failure,
    computation: (failure, previous) => failure ?? previous?.value ?? 'failed',
  });
  readonly open = computed(() => this.failure() !== null);
  readonly content = computed(() => {
    const failure = GEOLOCATION_FAILURES[this.shown()];
    const text = this.locale.text();

    return {
      title: text[failure.title],
      description: text[failure.description],
      retry: failure.retry,
    };
  });
}
