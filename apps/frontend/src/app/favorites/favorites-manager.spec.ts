import { CdkDragDrop } from '@angular/cdk/drag-drop';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { LanguageService } from '../language.service';
import { locationId, SavedLocation } from '../location/location';
import { SelectedLocation } from '../location/selected-location';
import { FavoritesManager, keyboardTarget } from './favorites-manager';
import { FavoritesStore } from './favorites-store';

function place(name: string, latitude: number): SavedLocation {
  return {
    id: locationId('HU', latitude, 19),
    name,
    country: 'Hungary',
    countryCode: 'HU',
    latitude,
    longitude: 19,
    timezone: 'Europe/Budapest',
    administrativeAreas: [],
  };
}

const first = place('Example One', 46);
const second = place('Example Two', 47);
const third = place('Example Three', 48);

async function render(
  locations: readonly SavedLocation[],
): Promise<{ fixture: ComponentFixture<FavoritesManager>; element: HTMLElement }> {
  TestBed.configureTestingModule({ providers: [provideRouter([{ path: '', children: [] }])] });
  TestBed.inject(LanguageService).setLanguage('en');
  TestBed.inject(FavoritesStore).restore(
    locations.map((location) => ({ location, visible: true })),
  );
  const fixture = TestBed.createComponent(FavoritesManager);
  await fixture.whenStable();

  return { fixture, element: fixture.nativeElement as HTMLElement };
}

function names(): string[] {
  return TestBed.inject(FavoritesStore)
    .entries()
    .map((entry) => entry.location.name);
}

function handles(element: HTMLElement): HTMLButtonElement[] {
  return [...element.querySelectorAll<HTMLButtonElement>('button.handle')];
}

function press(target: HTMLElement, key: string): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, cancelable: true, bubbles: true });
  target.dispatchEvent(event);

  return event;
}

describe('keyboardTarget', () => {
  it('maps the arrow keys to neighbours and Home/End to the ends', () => {
    expect(keyboardTarget('ArrowUp', 2, 4)).toBe(1);
    expect(keyboardTarget('ArrowDown', 2, 4)).toBe(3);
    expect(keyboardTarget('Home', 2, 4)).toBe(0);
    expect(keyboardTarget('End', 0, 4)).toBe(3);
    expect(keyboardTarget('Enter', 2, 4)).toBeNull();
  });
});

describe('favorites reordering', () => {
  it('labels each handle with its position and the reorder instructions', async () => {
    const { element } = await render([first, second]);
    const [handle] = handles(element);

    expect(handle?.getAttribute('aria-label')).toBe('Reorder Example One, position 1 of 2');
    expect(element.querySelector(`#${handle?.getAttribute('aria-describedby')}`)?.textContent).toBe(
      'Use the up and down arrow keys, or Home and End, to reorder favorites.',
    );
  });

  it('moves a favorite with the arrow keys, announces it and keeps focus on its handle', async () => {
    const { fixture, element } = await render([first, second, third]);
    const handle = handles(element)[0];

    if (!handle) {
      throw new Error('Missing handle');
    }

    handle.focus();
    const event = press(handle, 'ArrowDown');
    await fixture.whenStable();

    expect(event.defaultPrevented).toBe(true);
    expect(names()).toEqual(['Example Two', 'Example One', 'Example Three']);
    expect(element.querySelector('[role=status]')?.textContent).toBe(
      'Example One moved to position 2 of 3.',
    );
    expect(document.activeElement?.getAttribute('aria-label')).toBe(
      'Reorder Example One, position 2 of 3',
    );

    press(handles(element)[1] ?? handle, 'End');
    await fixture.whenStable();

    expect(names()).toEqual(['Example Two', 'Example Three', 'Example One']);
  });

  it('moves the same favorite on rapid presses that arrive before the re-render', async () => {
    const { fixture, element } = await render([first, second, third]);
    const handle = handles(element)[0];

    if (!handle) {
      throw new Error('Missing handle');
    }

    press(handle, 'ArrowDown');
    press(handle, 'ArrowDown');
    await fixture.whenStable();

    expect(names()).toEqual(['Example Two', 'Example Three', 'Example One']);
  });

  it('ignores moves past either end and keys that do not reorder', async () => {
    const { fixture, element } = await render([first, second]);
    const [top] = handles(element);

    if (!top) {
      throw new Error('Missing handle');
    }

    press(top, 'ArrowUp');
    const other = press(top, 'Tab');
    await fixture.whenStable();

    expect(names()).toEqual(['Example One', 'Example Two']);
    expect(other.defaultPrevented).toBe(false);
    expect(element.querySelector('[role=status]')?.textContent).toBe('');
  });

  it('persists only the final position of a drag', async () => {
    const { fixture } = await render([first, second, third]);

    fixture.componentInstance.drop({ previousIndex: 2, currentIndex: 0 } as CdkDragDrop<unknown>);
    fixture.componentInstance.drop({ previousIndex: 1, currentIndex: 1 } as CdkDragDrop<unknown>);

    expect(names()).toEqual(['Example Three', 'Example One', 'Example Two']);
  });

  it('offers no reordering for a single favorite', async () => {
    const single = await render([first]);

    expect(handles(single.element)).toHaveLength(0);
    expect(single.element.querySelector('.list')?.classList).toContain('cdk-drop-list-disabled');
  });
});

describe('opening a favorite', () => {
  it('selects the favorite and returns to the dashboard', async () => {
    const { fixture, element } = await render([first, second]);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/');

    element.querySelectorAll<HTMLButtonElement>('button.action:not(.remove)')[1]?.click();
    await fixture.whenStable();

    expect(TestBed.inject(SelectedLocation).location()).toEqual(second);
    expect(router.url).toBe('/');
  });
});
