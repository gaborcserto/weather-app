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
import { SegmentedControl } from '../shared/segmented-control/segmented-control';
import { TemperatureUnitPreference } from '../weather/temperature';
import { NavigationItem, NavigationMenu } from './navigation-menu';
import { NavigationPreview } from './navigation-preview';

const FOCUSABLE =
  'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled])';

/** Rendered controls that Tab reaches; only the checked radio of a group is a tab stop. */
function tabStops(dialog: HTMLDialogElement): HTMLElement[] {
  return Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (control) =>
      control.getClientRects().length > 0 &&
      !(control instanceof HTMLInputElement && control.type === 'radio' && !control.checked),
  );
}

@Component({
  selector: 'app-navigation-drawer',
  imports: [NgIcon, NavigationMenu, NavigationPreview, SegmentedControl],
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
  readonly preview = signal<NavigationItem | undefined>(undefined);

  private readonly router = inject(Router);
  private readonly dialog = viewChild<ElementRef<HTMLDialogElement>>('dialog');
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  /** True when the drawer closes because of navigation, so focus moves to the new content. */
  private navigating = false;
  private closingTimer: ReturnType<typeof setTimeout> | undefined;
  private frame = 0;
  private previousOverflow = '';
  private previousPadding = '';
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
    this.preview.set(undefined);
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

  activate(item: NavigationItem): void {
    if (item.preview && this.document.defaultView?.matchMedia?.('(min-width: 1200px)').matches) {
      this.preview.set(item);
    } else {
      void this.navigate(item.path);
    }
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

    if (this.document.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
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

    if (event.key !== 'Tab' || !dialog) {
      return;
    }

    const controls = tabStops(dialog);
    const first = controls[0];
    const last = controls.at(-1);
    const active = this.document.activeElement;

    if (event.shiftKey && active === first && last) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last && first) {
      event.preventDefault();
      first.focus();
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

    this.preview.set(undefined);
  }

  /** Opens the modal with page scrolling locked; the scrollbar's width is kept as padding. */
  private showModal(dialog: HTMLDialogElement): void {
    const root = this.document.documentElement;
    const body = this.document.body;
    const view = this.document.defaultView;
    const gap = (view?.innerWidth ?? 0) - root.clientWidth;

    this.previousOverflow = root.style.overflow;
    this.previousPadding = body.style.paddingRight;

    if (gap > 0) {
      const padding = Number.parseFloat(view?.getComputedStyle(body).paddingRight ?? '0') || 0;

      body.style.paddingRight = `${padding + gap}px`;
    }

    root.style.overflow = 'hidden';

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
    this.document.documentElement.style.overflow = this.previousOverflow;
    this.document.body.style.paddingRight = this.previousPadding;
  }

  private cancelPending(): void {
    clearTimeout(this.closingTimer);
    cancelAnimationFrame(this.frame);
  }
}
