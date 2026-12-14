import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type SpinnerSize = 'small' | 'medium' | 'large';

/**
 * Decorative by default, because the busy control around it states the loading; give it a `label`
 * when it stands alone. Under reduced motion it stays still.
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
