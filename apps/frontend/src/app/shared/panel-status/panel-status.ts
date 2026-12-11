import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCircleAlert, lucideRefreshCw } from '@ng-icons/lucide';

import { Spinner } from '../spinner/spinner';

export type PanelState =
  | 'loading'
  | 'refreshing'
  | 'empty'
  | 'unavailable'
  | 'error'
  | 'stale'
  | 'offline';

@Component({
  selector: 'app-panel-status',
  imports: [NgIcon, Spinner],
  providers: [provideIcons({ lucideCircleAlert, lucideRefreshCw })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (heading()) {
      <div class="panel">
        <div class="content" [attr.role]="state() === 'error' ? 'alert' : 'status'">
          @if (state() === 'loading' || state() === 'refreshing') {
            <app-spinner />
          } @else {
            <span class="art"><ng-icon name="lucideCircleAlert" aria-hidden="true" /></span>
            <h2>{{ heading() }}</h2>
          }
          <p>{{ message() }}</p>
        </div>
        <button
          type="button"
          class="retry"
          [attr.aria-disabled]="busy() ? 'true' : null"
          (click)="requestRetry()"
        >
          <ng-icon name="lucideRefreshCw" aria-hidden="true" />{{ retryLabel() }}
        </button>
      </div>
    } @else {
      <p
        [attr.role]="state() === 'error' ? 'alert' : 'status'"
        class="status"
        [class.error]="state() === 'error'"
      >
        <span class="indicator" aria-hidden="true"></span>{{ message() }}
      </p>
    }
  `,
  styles: [
    `
      :host {
        display: block;
      }
      .status {
        display: flex;
        align-items: center;
        gap: 0.5rem;
        color: var(--color-text-secondary);
      }
      .indicator {
        width: 0.5rem;
        height: 0.5rem;
        border-radius: 50%;
        background: var(--color-info);
        flex: none;
      }
      .error {
        color: var(--color-error);
      }
      .error .indicator {
        background: var(--color-error);
      }
      .panel {
        display: grid;
        justify-items: center;
        gap: var(--space-4);
        padding: var(--space-6) var(--space-3);
        text-align: center;
      }
      .content {
        display: grid;
        justify-items: center;
        gap: var(--space-2);
      }
      .content p,
      .content h2 {
        margin: 0;
      }
      .content p {
        color: var(--color-text-secondary);
        line-height: var(--leading-snug);
      }
      .content h2 {
        color: var(--color-text);
        font-size: var(--text-lg);
        line-height: var(--leading-tight);
      }
      .art {
        display: grid;
        place-items: center;
        width: 3rem;
        height: 3rem;
        border-radius: 50%;
        color: var(--color-accent);
        background: var(--color-metric-icon-surface);
        font-size: 1.5rem;
      }
      .retry {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: var(--space-2);
        min-height: 44px;
        padding: var(--space-2) var(--space-6);
        border: 0;
        border-radius: var(--radius-control);
        color: var(--color-segment-active-text);
        background: var(--color-segment-indicator);
        box-shadow: var(--shadow-segment-active);
        font: inherit;
        font-weight: 700;
        cursor: pointer;
      }
      .retry:hover:not([aria-disabled='true']) {
        background: color-mix(in srgb, var(--color-segment-indicator) 85%, var(--color-text));
      }
      .retry[aria-disabled='true'] {
        opacity: 0.6;
        cursor: not-allowed;
      }
    `,
  ],
})
export class PanelStatus {
  readonly state = input.required<PanelState>();
  readonly message = input.required<string>();
  readonly heading = input<string | null>(null);
  readonly retryLabel = input('');
  readonly retry = output<void>();

  busy(): boolean {
    return this.state() === 'loading' || this.state() === 'refreshing';
  }

  requestRetry(): void {
    if (!this.busy()) {
      this.retry.emit();
    }
  }
}
