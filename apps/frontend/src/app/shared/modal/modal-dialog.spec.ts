import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { MODAL_EXIT_MS, ModalDialog } from './modal-dialog';

@Component({
  imports: [ModalDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button id="invoker" type="button">Open</button>
    <app-modal-dialog
      role="alertdialog"
      [open]="open()"
      heading="Location unavailable"
      description="We couldn't determine your location."
      closeLabel="Close"
      (dismiss)="dismissals = dismissals + 1; open.set(false)"
    >
      <span icon>!</span>
      <button id="cancel" type="button">Cancel</button>
      <button id="retry" type="button" autofocus>Try again</button>
    </app-modal-dialog>
  `,
})
class Host {
  readonly open = signal(false);
  dismissals = 0;
}

interface Harness {
  readonly fixture: ComponentFixture<Host>;
  readonly element: HTMLElement;
  readonly dialog: HTMLDialogElement;
}

const showModal = vi.fn<(this: HTMLDialogElement) => void>(function (this: HTMLDialogElement) {
  this.setAttribute('open', '');
});

/** jsdom has no modal dialogs; a stand-in toggles `open` and fires `close` like a browser. */
function stubModalDialogs(): void {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value: showModal },
    close: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.removeAttribute('open');
        this.dispatchEvent(new Event('close'));
      },
    },
  });
}

function query<T extends Element>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);

  if (!element) {
    throw new Error(`Missing ${selector}`);
  }

  return element;
}

/** Renders in the document, because focus is only observable there. */
async function render(): Promise<Harness> {
  const fixture = TestBed.createComponent(Host);
  const element = fixture.nativeElement as HTMLElement;

  document.body.append(element);
  await fixture.whenStable();

  return { fixture, element, dialog: query<HTMLDialogElement>(element, 'dialog') };
}

async function setOpen(harness: Harness, open: boolean): Promise<void> {
  harness.fixture.componentInstance.open.set(open);
  await harness.fixture.whenStable();
}

describe('ModalDialog', () => {
  beforeAll(stubModalDialogs);

  afterAll(() => {
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
  });

  beforeEach(() => {
    showModal.mockClear();
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
    document.documentElement.style.overflow = '';
  });

  it('names and describes itself for assistive technology', async () => {
    const { dialog } = await render();
    const heading = query<HTMLElement>(dialog, 'h2');
    const description = query<HTMLElement>(dialog, 'p');

    expect(dialog.getAttribute('role')).toBe('alertdialog');
    expect(dialog.getAttribute('aria-labelledby')).toBe(heading.id);
    expect(heading.textContent).toBe('Location unavailable');
    expect(dialog.getAttribute('aria-describedby')).toBe(description.id);
    expect(description.textContent).toBe("We couldn't determine your location.");
    expect(query<HTMLElement>(dialog, '.icon').getAttribute('aria-hidden')).toBe('true');
    expect(query<HTMLElement>(dialog, '.close').getAttribute('aria-label')).toBe('Close');
  });

  it('opens as a modal, locks page scrolling and moves focus to the autofocus action', async () => {
    const harness = await render();
    query<HTMLButtonElement>(harness.element, '#invoker').focus();

    await setOpen(harness, true);

    expect(showModal).toHaveBeenCalledTimes(1);
    expect(harness.dialog.open).toBe(true);
    expect(document.documentElement.style.overflow).toBe('hidden');
    expect(document.activeElement?.id).toBe('retry');
  });

  it('never opens twice while it stays open', async () => {
    const harness = await render();

    await setOpen(harness, true);
    harness.fixture.componentRef.changeDetectorRef.markForCheck();
    await harness.fixture.whenStable();
    await setOpen(harness, true);

    expect(showModal).toHaveBeenCalledTimes(1);
    expect(harness.element.querySelectorAll('dialog[open]')).toHaveLength(1);
  });

  it('asks its owner to close on Escape instead of closing by itself', async () => {
    const harness = await render();
    await setOpen(harness, true);
    const escape = new Event('cancel', { cancelable: true });

    harness.dialog.dispatchEvent(escape);

    expect(escape.defaultPrevented).toBe(true);
    expect(harness.fixture.componentInstance.dismissals).toBe(1);
  });

  it('asks its owner to close from the close button', async () => {
    const harness = await render();
    await setOpen(harness, true);

    query<HTMLButtonElement>(harness.dialog, '.close').click();

    expect(harness.fixture.componentInstance.dismissals).toBe(1);
  });

  it('closes when its owner says so, unlocking the page and restoring focus', async () => {
    const harness = await render();
    const invoker = query<HTMLButtonElement>(harness.element, '#invoker');
    invoker.focus();
    await setOpen(harness, true);

    await setOpen(harness, false);

    expect(harness.dialog.open).toBe(false);
    expect(document.documentElement.style.overflow).toBe('');
    expect(document.activeElement).toBe(invoker);
  });

  it('plays its exit transition before leaving the top layer when motion is allowed', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const harness = await render();
    await setOpen(harness, true);
    vi.useFakeTimers();

    try {
      harness.fixture.componentInstance.open.set(false);
      // Angular schedules rendering with a zero-delay timer, which the fake clock now owns.
      await vi.advanceTimersByTimeAsync(0);

      expect(harness.dialog.open).toBe(true);
      expect(harness.dialog.classList.contains('visible')).toBe(false);

      await vi.advanceTimersByTimeAsync(MODAL_EXIT_MS);

      expect(harness.dialog.open).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps Tab and Shift+Tab inside the dialog', async () => {
    const harness = await render();
    await setOpen(harness, true);
    // jsdom has no layout; every control counts as rendered.
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([
      new DOMRect(),
    ] as unknown as DOMRectList);
    const close = query<HTMLButtonElement>(harness.dialog, '.close');
    const cancel = query<HTMLButtonElement>(harness.dialog, '#cancel');

    try {
      close.focus();
      const forward = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
      close.dispatchEvent(forward);

      expect(forward.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(cancel);

      const backward = new KeyboardEvent('keydown', {
        key: 'Tab',
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      });
      cancel.dispatchEvent(backward);

      expect(backward.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(close);
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('tells its owner when the browser closes it directly', async () => {
    const harness = await render();
    await setOpen(harness, true);

    harness.dialog.close();

    expect(harness.fixture.componentInstance.dismissals).toBe(1);
    expect(document.documentElement.style.overflow).toBe('');
  });
});
