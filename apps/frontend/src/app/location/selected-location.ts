import { Injectable, signal } from '@angular/core';

import { SavedLocation } from './location';

/** The location the dashboard shows; restored from preferences and replaced by search or geolocation. */
@Injectable({ providedIn: 'root' })
export class SelectedLocation {
  private readonly state = signal<SavedLocation | null>(null);
  readonly location = this.state.asReadonly();

  select(location: SavedLocation | null): void {
    this.state.set(location);
  }
}
