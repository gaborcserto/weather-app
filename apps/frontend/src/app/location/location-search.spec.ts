import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { provideGateway } from '../core/http/gateway';
import { LanguageService } from '../language.service';
import { toSavedLocation } from './location';
import { keepOptionInView, LocationSearch, nextIndex, SEARCH_DEBOUNCE_MS } from './location-search';
import { SelectedLocation } from './selected-location';

const freshness = {
  retrievedAt: '2026-12-09T10:00:00.000Z',
  staleAt: '2026-12-10T10:00:00.000Z',
  isStale: false,
};
const budapest = {
  latitude: 47.49801,
  longitude: 19.03991,
  name: 'Budapest',
  country: 'Hungary',
  countryCode: 'HU',
  administrativeAreas: ['Budapest'],
  timezone: 'Europe/Budapest',
};
const budakeszi = {
  ...budapest,
  latitude: 47.51,
  longitude: 18.93,
  name: 'Budakeszi',
  administrativeAreas: ['Pest'],
};
const countryless = { ...budapest, latitude: 1, country: null, countryCode: null };

interface Harness {
  fixture: ComponentFixture<LocationSearch>;
  http: HttpTestingController;
  input: HTMLInputElement;
  element: HTMLElement;
}

/** Renders under fake timers: Angular schedules change detection with a zero-delay timeout. */
async function stable(fixture: ComponentFixture<LocationSearch>): Promise<void> {
  const pending = fixture.whenStable();

  await vi.advanceTimersByTimeAsync(0);
  await pending;
}

async function setup(): Promise<Harness> {
  TestBed.configureTestingModule({
    providers: [provideGateway(), provideHttpClientTesting(), provideRouter([])],
  });
  TestBed.inject(LanguageService).setLanguage('en');
  const fixture = TestBed.createComponent(LocationSearch);
  await stable(fixture);
  const element = fixture.nativeElement as HTMLElement;
  const input = element.querySelector('input');

  if (!input) {
    throw new Error('Missing search input');
  }

  return { fixture, http: TestBed.inject(HttpTestingController), input, element };
}

async function type(harness: Harness, value: string): Promise<void> {
  harness.input.value = value;
  harness.input.dispatchEvent(new Event('input'));
  await stable(harness.fixture);
}

/** Advances the fake clock past the typing pause. */
async function settle(harness: Harness, elapsed = SEARCH_DEBOUNCE_MS): Promise<void> {
  await vi.advanceTimersByTimeAsync(elapsed);
  await stable(harness.fixture);
}

function press(harness: Harness, key: string): void {
  harness.input.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }));
}

const isSearch = (request: { url: string }): boolean => request.url === '/api/v1/geocoding/search';

describe('toSavedLocation', () => {
  it('requires a country identity and normalizes the code', () => {
    expect(toSavedLocation(countryless)).toBeNull();
    expect(toSavedLocation({ ...budapest, countryCode: 'hu' })?.id).toBe('HU:47.4980:19.0399');
  });
});

describe('nextIndex', () => {
  it('starts at either end and wraps around the options', () => {
    expect(nextIndex(-1, 1, 3)).toBe(0);
    expect(nextIndex(-1, -1, 3)).toBe(2);
    expect(nextIndex(2, 1, 3)).toBe(0);
    expect(nextIndex(0, -1, 3)).toBe(2);
    expect(nextIndex(1, 1, 3)).toBe(2);
  });
});

describe('keepOptionInView', () => {
  function list(scrollTop: number): HTMLElement {
    const element = document.createElement('ul');
    Object.defineProperty(element, 'clientHeight', { value: 100 });
    element.scrollTop = scrollTop;

    return element;
  }

  function option(offsetTop: number): HTMLElement {
    const element = document.createElement('li');
    Object.defineProperty(element, 'offsetTop', { value: offsetTop });
    Object.defineProperty(element, 'offsetHeight', { value: 30 });

    return element;
  }

  it('scrolls only the list, by the least distance that reveals the option', () => {
    const below = list(0);
    keepOptionInView(below, option(120));

    expect(below.scrollTop).toBe(54);

    const above = list(200);
    keepOptionInView(above, option(150));

    expect(above.scrollTop).toBe(146);

    const visible = list(40);
    keepOptionInView(visible, option(60));

    expect(visible.scrollTop).toBe(40);
  });
});

describe('LocationSearch', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('waits for three characters and a typing pause before one request', async () => {
    const harness = await setup();

    await type(harness, 'Bu');
    await settle(harness);

    harness.http.expectNone(isSearch);

    await type(harness, 'Bud');
    await settle(harness, SEARCH_DEBOUNCE_MS - 1);
    await type(harness, 'Buda');
    await settle(harness, SEARCH_DEBOUNCE_MS - 1);

    harness.http.expectNone(isSearch);

    await settle(harness, 1);
    const request = harness.http.expectOne(isSearch);

    expect(request.request.params.get('query')).toBe('Buda');
    expect(request.request.params.get('language')).toBe('en');
    request.flush({ locations: [budapest, countryless, budakeszi], freshness });
    await stable(harness.fixture);

    const options = [...harness.element.querySelectorAll('[role="option"]')];
    const parts = (option: Element): string =>
      [...option.children].map((part) => part.textContent?.trim()).join(' | ');

    expect(options.map(parts)).toEqual(['Budapest | Hungary', 'Budakeszi | Pest, Hungary']);
    expect(harness.input.getAttribute('aria-expanded')).toBe('true');
    expect(harness.element.querySelector('[role="status"]')?.textContent).toContain(
      '2 locations found',
    );
  });

  it('cancels an in-flight search when the query changes', async () => {
    const harness = await setup();
    await type(harness, 'Buda');
    await settle(harness);
    const first = harness.http.expectOne(isSearch);
    await type(harness, 'Budapest');
    await settle(harness);

    expect(first.cancelled).toBe(true);
    harness.http.expectOne(isSearch).flush({ locations: [budapest], freshness });
  });

  it('selects with the keyboard and announces the choice', async () => {
    const harness = await setup();
    await type(harness, 'Buda');
    await settle(harness);
    harness.http.expectOne(isSearch).flush({ locations: [budapest, budakeszi], freshness });
    await stable(harness.fixture);

    press(harness, 'ArrowDown');
    press(harness, 'ArrowDown');
    await stable(harness.fixture);
    expect(harness.input.getAttribute('aria-activedescendant')).toBe('location-option-1');

    press(harness, 'ArrowDown');
    await stable(harness.fixture);
    expect(harness.input.getAttribute('aria-activedescendant')).toBe('location-option-0');

    press(harness, 'Enter');
    await stable(harness.fixture);

    expect(TestBed.inject(SelectedLocation).location()?.name).toBe('Budapest');
    expect(harness.input.value).toBe('');
    expect(harness.input.getAttribute('aria-expanded')).toBe('false');
    expect(harness.element.querySelector('[role="status"]')?.textContent).toContain(
      'Budapest selected.',
    );
  });

  it('keeps the input and its suggestions in one field, apart from the location button', async () => {
    const harness = await setup();
    await type(harness, 'Buda');
    await settle(harness);
    harness.http.expectOne(isSearch).flush({ locations: [budapest, budakeszi], freshness });
    await stable(harness.fixture);
    const field = harness.element.querySelector('.field');
    const first = harness.element.querySelector('#location-option-0');

    expect(field?.contains(harness.input)).toBe(true);
    expect(field?.querySelector('[role="listbox"]')).not.toBeNull();
    expect(field?.querySelector('button')).toBeNull();
    expect(first?.querySelector('.name')?.textContent).toBe('Budapest');
    expect(first?.querySelector('.region')?.textContent).toContain('Hungary');
  });

  it('scrolls the list, not the page, to the active option', async () => {
    const harness = await setup();
    await type(harness, 'Buda');
    await settle(harness);
    harness.http.expectOne(isSearch).flush({ locations: [budapest, budakeszi], freshness });
    await stable(harness.fixture);
    const listbox = harness.element.querySelector<HTMLElement>('[role="listbox"]');
    const second = harness.element.querySelector<HTMLElement>('#location-option-1');

    if (!listbox || !second) {
      throw new Error('Missing suggestions');
    }

    Object.defineProperty(listbox, 'clientHeight', { value: 40 });
    Object.defineProperty(second, 'offsetTop', { value: 60 });
    Object.defineProperty(second, 'offsetHeight', { value: 40 });
    const pageScroll = vi.spyOn(window, 'scrollTo');
    press(harness, 'ArrowUp');
    await stable(harness.fixture);

    expect(listbox.scrollTop).toBe(64);
    expect(pageScroll).not.toHaveBeenCalled();
  });

  it('closes with Escape and clears the query on a second Escape', async () => {
    const harness = await setup();
    await type(harness, 'Buda');
    await settle(harness);
    harness.http.expectOne(isSearch).flush({ locations: [], freshness });
    await stable(harness.fixture);
    expect(harness.element.querySelector('.popup')?.textContent).toContain('No locations found.');

    press(harness, 'Escape');
    await stable(harness.fixture);
    expect(harness.input.getAttribute('aria-expanded')).toBe('false');

    press(harness, 'Escape');
    await stable(harness.fixture);
    expect(harness.input.value).toBe('');
  });

  it('reports failures and retries the same query', async () => {
    const harness = await setup();
    await type(harness, 'Buda');
    await settle(harness);
    harness.http.expectOne(isSearch).flush(
      {
        statusCode: 503,
        code: 'SERVICE_UNAVAILABLE',
        message: 'x',
        requestId: 'r',
        retryable: true,
      },
      { status: 503, statusText: 'Service Unavailable' },
    );
    await stable(harness.fixture);
    const retry = harness.element.querySelector<HTMLButtonElement>('.retry');

    expect(harness.element.querySelector('.popup')?.textContent).toContain(
      'Locations could not be loaded.',
    );
    retry?.click();
    await settle(harness);
    harness.http.expectOne(isSearch).flush({ locations: [budapest], freshness });
  });

  it('explains the geolocation limitation without requesting a position', async () => {
    const harness = await setup();
    const selected = TestBed.inject(SelectedLocation);
    const before = selected.location();
    const getCurrentPosition = vi.fn();
    vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition } });
    harness.element.querySelector<HTMLButtonElement>('.icon-button')?.click();
    await stable(harness.fixture);

    expect(getCurrentPosition).not.toHaveBeenCalled();
    expect(harness.element.querySelector('.popup.open')?.textContent).toContain(
      'not available yet',
    );
    expect(selected.location()).toBe(before);
    harness.http.expectNone(() => true);
  });

  it('moves focus to the search field after the geolocation notice, and typing replaces it', async () => {
    const harness = await setup();
    harness.element.querySelector<HTMLButtonElement>('.icon-button')?.click();
    await stable(harness.fixture);

    expect(document.activeElement).toBe(harness.input);
    expect(harness.input.getAttribute('aria-expanded')).toBe('true');

    harness.input.value = 'Bud';
    harness.input.dispatchEvent(new Event('input'));
    await stable(harness.fixture);

    expect(harness.element.querySelector('.popup')?.textContent).not.toContain('not available yet');
  });
});
