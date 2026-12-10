import { DOCUMENT } from '@angular/common';
import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { EMPTY, fromEvent, Observable } from 'rxjs';

/**
 * The browser's connectivity hint. `navigator.onLine` can report true behind a captive portal, so
 * this only drives messaging and reconnect refreshes; requests still report their own failures.
 */
@Injectable({ providedIn: 'root' })
export class Connectivity {
  private readonly view = inject(DOCUMENT).defaultView;
  private readonly state = signal(this.view?.navigator.onLine ?? true);
  readonly online = this.state.asReadonly();

  /** Emits when the browser regains a connection, so data owners can refresh at once. */
  readonly reconnects: Observable<Event> = this.view ? fromEvent(this.view, 'online') : EMPTY;

  constructor() {
    const view = this.view;

    if (!view) {
      return;
    }

    const update = (): void => this.state.set(view.navigator.onLine);
    view.addEventListener('online', update);
    view.addEventListener('offline', update);
    inject(DestroyRef).onDestroy(() => {
      view.removeEventListener('online', update);
      view.removeEventListener('offline', update);
    });
  }
}
