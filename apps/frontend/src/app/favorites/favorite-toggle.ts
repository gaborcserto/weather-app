import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideHeart } from '@ng-icons/lucide';

import { LanguageService } from '../language.service';
import { localizedLocation, SavedLocation } from '../location/location';
import { FAVORITES_LIMIT, FavoritesStore } from './favorites-store';

/** The heart's feedback after a press; none on first render or when state is restored. */
type ToggleMotion = 'added' | 'removed' | null;

/**
 * Saves or removes a location as a favorite. A saved favorite for the same settlement counts as
 * this location, so the heart is filled for it and removing removes that favorite. The label
 * states the action a press performs, and each change is announced. The store updates first; the
 * heart's short animation only follows it.
 */
@Component({
  selector: 'app-favorite-toggle',
  imports: [NgIcon],
  providers: [provideIcons({ lucideHeart })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<button
      type="button"
      [class.icon-filled]="saved()"
      [attr.aria-label]="label()"
      [attr.title]="label()"
      (click)="toggle()"
    >
      <ng-icon
        name="lucideHeart"
        aria-hidden="true"
        [class.added]="motion() === 'added'"
        [class.removed]="motion() === 'removed'"
        (animationend)="motion.set(null)"
      />
    </button>
    <p class="visually-hidden" role="status">{{ announcement() }}</p>`,
  styleUrl: './favorite-toggle.scss',
})
export class FavoriteToggle {
  private readonly locale = inject(LanguageService);
  private readonly store = inject(FavoritesStore);
  readonly location = input.required<SavedLocation>();
  readonly announcement = signal('');
  readonly motion = signal<ToggleMotion>(null);

  readonly savedEntry = computed(() => this.store.find(this.location()));
  readonly saved = computed(() => this.savedEntry() !== undefined);

  /** The place name in the active language; labels and announcements use it. */
  private readonly name = computed(
    () => localizedLocation(this.location(), this.locale.language()).name,
  );

  readonly label = computed(() => {
    const name = this.name();

    if (this.saved()) {
      return this.locale.format('favoriteRemove', { name });
    }

    return this.store.full()
      ? this.locale.format('favoritesFull', { limit: FAVORITES_LIMIT, name })
      : this.locale.format('favoriteAdd', { name });
  });

  toggle(): void {
    const location = this.location();
    const name = this.name();
    const savedEntry = this.savedEntry();

    if (savedEntry) {
      this.store.remove(savedEntry.location.id);
      this.announcement.set(this.locale.format('favoriteRemoved', { name }));
      this.motion.set('removed');
    } else if (this.store.add(location)) {
      this.announcement.set(this.locale.format('favoriteAdded', { name }));
      this.motion.set('added');
    } else {
      this.announcement.set(this.locale.format('favoritesFull', { limit: FAVORITES_LIMIT, name }));
    }
  }
}
