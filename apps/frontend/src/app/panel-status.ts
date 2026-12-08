import { ChangeDetectionStrategy, Component, input } from '@angular/core';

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
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<p
    [attr.role]="state() === 'error' ? 'alert' : 'status'"
    class="status"
    [class.error]="state() === 'error'"
  >
    <span class="indicator" aria-hidden="true"></span>{{ message() }}
  </p>`,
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
    `,
  ],
})
export class PanelStatus {
  readonly state = input.required<PanelState>();
  readonly message = input.required<string>();
}
