import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

@Component({
  selector: 'app-autocomplete-fixture',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './autocomplete-fixture.html',
  styleUrl: './autocomplete-fixture.scss',
})
export class AutocompleteFixture {
  readonly states = ['results', 'loading', 'empty', 'error'] as const;
  readonly open = signal(false);
  readonly state = signal<'results' | 'loading' | 'empty' | 'error'>('results');
}
