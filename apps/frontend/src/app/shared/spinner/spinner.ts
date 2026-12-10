import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type SpinnerSize = 'small' | 'medium' | 'large';

/**
 * A thin circular loading indicator drawn in CSS: a conic gradient masked to a ring, fading towards
 * its tail and turning about its exact centre in `currentColor`. It is decorative by default,
 * because the busy control around it states the loading itself; give it a `label` when it stands
 * alone. Under reduced motion it stays still and the label or the busy control still says so.
 */
@Component({
  selector: 'app-spinner',
  template: '',
  styleUrl: './spinner.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.spinner-small]': "size() === 'small'",
    '[class.spinner-large]': "size() === 'large'",
    '[attr.role]': "label() ? 'status' : null",
    '[attr.aria-label]': 'label()',
    '[attr.aria-hidden]': "label() ? null : 'true'",
  },
})
export class Spinner {
  readonly size = input<SpinnerSize>('medium');
  readonly label = input<string | null>(null);
}
