import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import { NewsApi } from '../news/news-api';
import { NavigationDrawer } from './navigation-drawer';

interface Drawer {
  readonly fixture: ComponentFixture<NavigationDrawer>;
  readonly element: HTMLElement;
  readonly dialog: HTMLDialogElement;
}

function query<T extends Element>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);

  if (!element) {
    throw new Error(`Missing ${selector}`);
  }

  return element;
}

/** Renders the drawer with a modal stand-in, since jsdom does not implement dialog modality. */
function renderDrawer(): Drawer {
  const fixture = TestBed.createComponent(NavigationDrawer);
  fixture.detectChanges();
  const element = fixture.nativeElement as HTMLElement;
  const dialog = query<HTMLDialogElement>(element, 'dialog');

  dialog.showModal = () => dialog.setAttribute('open', '');
  dialog.close = () => {
    dialog.removeAttribute('open');
    dialog.dispatchEvent(new Event('close'));
  };

  return { fixture, element, dialog };
}

/** Focus is observable only for elements in the document. */
function attach(element: HTMLElement): void {
  document.body.append(element);
  onTestFinished(() => element.remove());
}

describe('navigation drawer', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: NewsApi, useValue: { sources: () => of({ sources: [] }) } },
      ],
    }),
  );

  afterEach(() => {
    vi.useRealTimers();
    document.documentElement.style.overflow = '';
    document.body.style.paddingRight = '';
  });

  it('can be destroyed before its view is initialized', () => {
    const fixture = TestBed.createComponent(NavigationDrawer);

    expect(() => fixture.destroy()).not.toThrow();
  });

  it('wraps keyboard focus between the close button and the temperature unit', () => {
    const { fixture, element, dialog } = renderDrawer();
    attach(element);
    const close = query<HTMLButtonElement>(element, '.close');

    fixture.componentInstance.open(document.createElement('button'));
    fixture.detectChanges();
    const unit = query<HTMLInputElement>(element, 'app-segmented-control input:checked');

    // jsdom has no layout; every control counts as rendered.
    for (const control of dialog.querySelectorAll<HTMLElement>('button, input')) {
      Object.defineProperty(control, 'getClientRects', { value: () => [new DOMRect()] });
    }

    close.focus();
    close.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }),
    );

    expect(document.activeElement).toBe(unit);

    unit.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }),
    );

    expect(document.activeElement).toBe(close);
  });

  it('restores scroll styles if opening the native dialog fails', () => {
    const { fixture, dialog } = renderDrawer();

    dialog.showModal = () => {
      throw new Error('Dialog unavailable');
    };

    expect(() => fixture.componentInstance.open(document.createElement('button'))).toThrow(
      'Dialog unavailable',
    );
    expect(document.documentElement.style.overflow).toBe('');
  });

  it('keeps the modal open while closing and restores the page afterward', () => {
    vi.useFakeTimers();
    const { fixture, dialog } = renderDrawer();
    const trigger = document.createElement('button');
    attach(trigger);

    fixture.componentInstance.open(trigger);

    expect(dialog.open).toBe(true);
    expect(document.documentElement.style.overflow).toBe('hidden');

    fixture.componentInstance.dismiss();

    expect(dialog.open).toBe(true);

    vi.advanceTimersByTime(300);

    expect(dialog.open).toBe(false);
    expect(document.documentElement.style.overflow).toBe('');
    expect(document.activeElement).toBe(trigger);
  });

  it('cancels a pending close when reopened', () => {
    vi.useFakeTimers();
    const { fixture, dialog } = renderDrawer();
    const trigger = document.createElement('button');

    fixture.componentInstance.open(trigger);
    fixture.componentInstance.dismiss();
    fixture.componentInstance.open(trigger);
    vi.advanceTimersByTime(300);

    expect(dialog.open).toBe(true);
    expect(fixture.componentInstance.expanded()).toBe(true);

    fixture.destroy();

    expect(document.documentElement.style.overflow).toBe('');
  });

  it('retains the selected temperature unit while closing and reopening', () => {
    vi.useFakeTimers();
    const { fixture, element, dialog } = renderDrawer();
    const trigger = document.createElement('button');

    fixture.componentInstance.open(trigger);
    fixture.detectChanges();
    const fahrenheit = query<HTMLInputElement>(
      element,
      'input[name="temperature-unit"][value="f"]',
    );
    fahrenheit.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.units.unit()).toBe('f');
    expect(dialog.open).toBe(true);

    fixture.componentInstance.dismiss();
    vi.advanceTimersByTime(300);
    fixture.componentInstance.open(trigger);
    fixture.detectChanges();

    expect(fahrenheit.checked).toBe(true);

    fixture.destroy();
    const recreated = TestBed.createComponent(NavigationDrawer);

    expect(recreated.componentInstance.units.unit()).toBe('f');
  });
});
