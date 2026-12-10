import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideTrash2 } from '@ng-icons/lucide';

import { LanguageService } from '../language.service';
import { locationDetail, SavedLocation } from '../location/location';
import { FavoritesStore } from './favorites-store';

/**
 * Manages saved favorites: dashboard visibility is a checkbox, removal a distinct action. The
 * compact drawer variant offers visibility only.
 */
@Component({
  selector: 'app-favorites-manager',
  imports: [NgIcon],
  providers: [provideIcons({ lucideTrash2 })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './favorites-manager.html',
  styleUrl: './favorites-manager.scss',
})
export class FavoritesManager {
  readonly locale = inject(LanguageService);
  readonly store = inject(FavoritesStore);
  readonly compact = input(false);
  readonly announcement = signal('');
  readonly detail = locationDetail;

  toggle(location: SavedLocation, event: Event): void {
    if (event.target instanceof HTMLInputElement) {
      this.store.setVisible(location.id, event.target.checked);
    }
  }

  remove(location: SavedLocation, row: HTMLElement): void {
    const next = row.nextElementSibling ?? row.previousElementSibling;

    this.store.remove(location.id);
    this.announcement.set(this.locale.format('favoriteRemoved', { name: location.name }));
    // Keep keyboard focus within the list instead of losing it with the removed row.
    next?.querySelector<HTMLElement>('input, button')?.focus();
  }
}
