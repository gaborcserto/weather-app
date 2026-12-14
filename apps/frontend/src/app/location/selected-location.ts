import { Injectable, signal } from '@angular/core';
import { Subject } from 'rxjs';

import { SavedLocation } from './location';

@Injectable({ providedIn: 'root' })
export class SelectedLocation {
  private readonly state = signal<SavedLocation | null>(null);
  private readonly selections = new Subject<SavedLocation | null>();
  readonly location = this.state.asReadonly();
  /** Every selection, emitted synchronously, so pending work can be abandoned the moment it is stale. */
  readonly changes = this.selections.asObservable();

  select(location: SavedLocation | null): void {
    this.state.set(location);
    this.selections.next(location);
  }

  // Not a new selection: nothing is emitted on {@link changes}.
  refine(location: SavedLocation): void {
    if (this.state()?.id === location.id) {
      this.state.set(location);
    }
  }
}
