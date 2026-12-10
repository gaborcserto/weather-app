import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideX } from '@ng-icons/lucide';

import { LanguageService } from '../language.service';
import { NewsSourceTags } from '../news/news-source-tags';
import {
  containTabFocus,
  lockPageScroll,
  prefersReducedMotion,
} from '../shared/modal/modal-support';
import { SegmentedControl } from '../shared/segmented-control/segmented-control';
import { TemperatureUnitPreference } from '../weather/temperature';
import { NavigationMenu } from './navigation-menu';

@Component({
  selector: 'app-navigation-drawer',
  imports: [NgIcon, NavigationMenu, NewsSourceTags, SegmentedControl],
  providers: [provideIcons({ lucideX })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './navigation-drawer.html',
  styleUrl: './navigation-drawer.scss',
})
export class NavigationDrawer {
  readonly locale = inject(LanguageService);
  readonly units = inject(TemperatureUnitPreference);
  readonly unitOptions = [
    { value: 'c' as const, label: '°C' },
    { value: 'f' as const, label: '°F' },
  ];
  readonly expanded = signal(false);
  /** Becomes true at the first opening and stays true, keeping the drawer content mounted. */
  readonly opened = signal(false);

  private readonly router = inject(Router);
  private readonly dialog = viewChild<ElementRef<HTMLDialogElement>>('dialog');
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  /** True when the drawer closes because of navigation, so focus moves to the new content. */
  private navigating = false;
  private closingTimer: ReturnType<typeof setTimeout> | undefined;
  private frame = 0;
  private restoreScroll: (() => void) | undefined;
  private invoker: HTMLButtonElement | undefined;

  constructor() {
    afterNextRender(() => {
      this.router.events.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((event) => {
        if (event instanceof NavigationEnd && this.expanded()) {
          this.navigating = true;
          this.dismiss();
        }
      });
    });

    this.destroyRef.onDestroy(() => {
      this.cancelPending();
      const dialog = this.dialog()?.nativeElement;

      if (dialog?.open) {
        dialog.close();
        this.unlockScroll();
      }
    });
  }

  open(invoker: HTMLButtonElement): void {
    const dialog = this.dialog()?.nativeElement;

    if (!dialog) {
      return;
    }

    this.invoker = invoker;
    this.navigating = false;
    this.opened.set(true);
    this.cancelPending();

    if (!dialog.open) {
      this.showModal(dialog);
    }

    this.expanded.set(true);
    // Two frames let the closed state render first, so the entry transition runs.
    this.frame = requestAnimationFrame(() => {
      this.frame = requestAnimationFrame(() => dialog.classList.add('visible'));
    });
  }

  async navigate(path: string): Promise<void> {
    try {
      const success = this.router.url === path || (await this.router.navigateByUrl(path));

      if (success && this.dialog()?.nativeElement.open) {
        this.navigating = true;
        this.dismiss();
      }
    } catch {
      // Keep the drawer open if navigation cannot complete.
    }
  }

  dismiss(): void {
    const dialog = this.dialog()?.nativeElement;

    if (!dialog?.open || !this.expanded()) {
      return;
    }

    this.cancelPending();
    this.expanded.set(false);
    dialog.classList.remove('visible');

    if (prefersReducedMotion(this.document)) {
      this.finishClose();
    } else {
      this.closingTimer = setTimeout(() => this.finishClose(), 300);
    }
  }

  cancel(event: Event): void {
    event.preventDefault();
    this.dismiss();
  }

  containFocus(event: KeyboardEvent): void {
    const dialog = this.dialog()?.nativeElement;

    if (dialog) {
      containTabFocus(dialog, event);
    }
  }

  backdrop(event: MouseEvent): void {
    if (event.target === this.dialog()?.nativeElement) {
      this.dismiss();
    }
  }

  closed(): void {
    const dialog = this.dialog()?.nativeElement;

    if (!dialog || dialog.open) {
      return;
    }

    this.cancelPending();
    this.expanded.set(false);
    this.unlockScroll();

    if (this.navigating) {
      this.document.getElementById('main')?.focus();
      this.navigating = false;
    } else {
      this.invoker?.focus();
    }
  }

  /** Opens the modal with page scrolling locked. */
  private showModal(dialog: HTMLDialogElement): void {
    this.restoreScroll = lockPageScroll(this.document);

    try {
      dialog.showModal();
    } catch (error) {
      this.unlockScroll();
      throw error;
    }
  }

  private finishClose(): void {
    const dialog = this.dialog()?.nativeElement;

    if (dialog?.open) {
      dialog.close();
    }

    this.unlockScroll();
  }

  private unlockScroll(): void {
    this.restoreScroll?.();
    this.restoreScroll = undefined;
  }

  private cancelPending(): void {
    clearTimeout(this.closingTimer);
    cancelAnimationFrame(this.frame);
  }
}
