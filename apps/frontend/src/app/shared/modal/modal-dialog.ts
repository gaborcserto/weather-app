import { DOCUMENT } from '@angular/common';
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  untracked,
  viewChild,
} from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideX } from '@ng-icons/lucide';

import { containTabFocus, lockPageScroll, prefersReducedMotion, tabStops } from './modal-support';

/** Matches the panel's exit transition (--motion-normal), after which the dialog leaves the top layer. */
export const MODAL_EXIT_MS = 180;

let nextId = 0;

/**
 * A compact, centred modal on the native `<dialog>`: the page behind it is inert, focus moves in
 * on opening, stays inside and returns to the previously focused control on closing. It never
 * closes by itself: Escape and the close button ask the owner through `dismiss`, and the owner
 * closes it by setting `open` to false. Content and actions are projected; an `[icon]` slot sits
 * above the title. The control marked `autofocus` receives focus first.
 */
@Component({
  selector: 'app-modal-dialog',
  imports: [NgIcon],
  providers: [provideIcons({ lucideX })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './modal-dialog.html',
  styleUrl: './modal-dialog.scss',
})
export class ModalDialog {
  readonly open = input.required<boolean>();
  readonly heading = input.required<string>();
  readonly description = input.required<string>();
  readonly closeLabel = input.required<string>();
  /** `alertdialog` for messages that interrupt the user, such as errors. */
  readonly role = input<'dialog' | 'alertdialog'>('dialog');
  readonly dismiss = output<void>();

  private readonly id = nextId++;
  readonly headingId = `modal-dialog-heading-${this.id}`;
  readonly descriptionId = `modal-dialog-description-${this.id}`;

  private readonly document = inject(DOCUMENT);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private restoreScroll: (() => void) | undefined;
  private returnFocus: HTMLElement | null = null;
  private exitTimer: ReturnType<typeof setTimeout> | undefined;
  private frame = 0;

  constructor() {
    afterRenderEffect({
      write: () => {
        const open = this.open();

        untracked(() => (open ? this.show() : this.hide()));
      },
    });

    inject(DestroyRef).onDestroy(() => {
      this.cancelPending();

      if (this.dialog().nativeElement.open) {
        this.dialog().nativeElement.close();
      }

      this.release();
    });
  }

  /** Escape: the owner decides; the dialog stays until `open` turns false. */
  cancel(event: Event): void {
    event.preventDefault();
    this.dismiss.emit();
  }

  containFocus(event: KeyboardEvent): void {
    containTabFocus(this.dialog().nativeElement, event);
  }

  /**
   * The browser may close the dialog itself, for example on a repeated Escape it does not let the
   * page cancel. The page is then released, and the owner is told if it still expects it open.
   */
  closed(): void {
    this.release();

    if (this.open()) {
      this.dismiss.emit();
    }
  }

  private show(): void {
    const dialog = this.dialog().nativeElement;

    this.cancelPending();

    if (!dialog.open) {
      const active = this.document.activeElement;

      this.returnFocus = active instanceof HTMLElement ? active : null;
      this.restoreScroll = lockPageScroll(this.document);
      dialog.showModal();
    }

    this.initialFocus(dialog).focus();
    // Two frames let the closed state render first, so the entry transition runs.
    this.frame = requestAnimationFrame(() => {
      this.frame = requestAnimationFrame(() => dialog.classList.add('visible'));
    });
  }

  private hide(): void {
    const dialog = this.dialog().nativeElement;

    this.cancelPending();

    if (!dialog.open) {
      return;
    }

    dialog.classList.remove('visible');

    if (prefersReducedMotion(this.document)) {
      dialog.close();
    } else {
      this.exitTimer = setTimeout(() => dialog.close(), MODAL_EXIT_MS);
    }
  }

  private initialFocus(dialog: HTMLDialogElement): HTMLElement {
    return dialog.querySelector<HTMLElement>('[autofocus]') ?? tabStops(dialog)[0] ?? dialog;
  }

  /** Unlocks the page and returns focus once, whichever way the dialog closed. */
  private release(): void {
    this.restoreScroll?.();
    this.restoreScroll = undefined;

    const target = this.returnFocus;

    this.returnFocus = null;

    if (target?.isConnected) {
      target.focus();
    }
  }

  private cancelPending(): void {
    clearTimeout(this.exitTimer);
    cancelAnimationFrame(this.frame);
  }
}
