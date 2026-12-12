import { TestBed } from '@angular/core/testing';
import { provideIcons } from '@ng-icons/core';
import { lucideCloudRain, lucideThermometer } from '@ng-icons/lucide';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SegmentedControl } from './segmented-control';

describe('segmented control', () => {
  it('exposes a labelled single selection and emits the chosen option', async () => {
    const fixture = TestBed.createComponent(SegmentedControl<string>);
    fixture.componentRef.setInput('name', 'example');
    fixture.componentRef.setInput('label', 'Example choices');
    fixture.componentRef.setInput('options', [
      { value: 'one', label: 'One' },
      { value: 'two', label: 'Two' },
      { value: 'three', label: 'Three' },
    ]);
    fixture.componentRef.setInput('value', 'one');
    const selections: string[] = [];
    fixture.componentInstance.valueChange.subscribe((value) => selections.push(value));
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const radios = element.querySelectorAll<HTMLInputElement>('input[type=radio]');

    expect(element.querySelector('legend')?.textContent).toBe('Example choices');
    expect(radios.length).toBe(3);
    expect(radios[0]?.checked).toBe(true);

    radios[2]?.click();

    expect(selections).toEqual(['three']);

    fixture.componentRef.setInput('value', 'three');
    await fixture.whenStable();

    expect(radios[2]?.checked).toBe(true);
    expect(radios[0]?.checked).toBe(false);

    fixture.componentRef.setInput('value', 'missing');
    await fixture.whenStable();

    expect(element.querySelector('input:checked')).toBeNull();
    expect(element.querySelector('.indicator')?.hasAttribute('hidden')).toBe(true);
  });
});

describe('selected colours', () => {
  it('repeats every segment inside the hidden indicator, aligned with the radio labels', async () => {
    const fixture = TestBed.createComponent(SegmentedControl<string>);
    fixture.componentRef.setInput('name', 'length');
    fixture.componentRef.setInput('label', 'Forecast length');
    fixture.componentRef.setInput('options', [
      { value: 'week', label: '7 days' },
      { value: 'fortnight', label: '14 days', disabled: true },
    ]);
    fixture.componentRef.setInput('value', 'week');
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const indicator = element.querySelector('.indicator');
    const copies = [...(indicator?.querySelectorAll('.selected-segments > .segment') ?? [])];

    expect(indicator?.getAttribute('aria-hidden')).toBe('true');
    expect(indicator?.querySelector('input, label')).toBeNull();
    expect(copies.map((copy) => copy.textContent?.trim())).toEqual(['7 days', '14 days']);
    expect(copies.map((copy) => copy.classList.contains('disabled'))).toEqual([false, true]);
    expect(
      [...element.querySelectorAll('label')].map((label) => label.textContent?.trim()),
    ).toEqual(['7 days', '14 days']);
  });
});

describe('disabled segments', () => {
  it('disables unavailable options so they cannot be chosen', async () => {
    const fixture = TestBed.createComponent(SegmentedControl<string>);
    fixture.componentRef.setInput('name', 'length');
    fixture.componentRef.setInput('label', 'Forecast length');
    fixture.componentRef.setInput('options', [
      { value: 'week', label: '7 days' },
      { value: 'fortnight', label: '14 days', disabled: true },
    ]);
    fixture.componentRef.setInput('value', 'week');
    const selections: string[] = [];
    fixture.componentInstance.valueChange.subscribe((value) => selections.push(value));
    await fixture.whenStable();
    const radios = (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLInputElement>(
      'input[type=radio]',
    );

    expect(radios[0]?.disabled).toBe(false);
    expect(radios[1]?.disabled).toBe(true);

    radios[1]?.click();

    expect(selections).toEqual([]);
    expect(radios[0]?.checked).toBe(true);
  });
});

describe('scrollable segmented control', () => {
  // jsdom implements neither layout nor element scrolling.
  const scrollTo = vi.fn();

  beforeEach(() => {
    Object.defineProperty(HTMLElement.prototype, 'scrollTo', {
      configurable: true,
      value: scrollTo,
    });
  });

  afterEach(() => {
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
    scrollTo.mockReset();
  });

  function render(value: string) {
    const fixture = TestBed.createComponent(SegmentedControl<string>);
    fixture.componentRef.setInput('name', 'sources');
    fixture.componentRef.setInput('label', 'Sources');
    fixture.componentRef.setInput('scrollable', true);
    fixture.componentRef.setInput('options', [
      { value: 'all', label: 'All' },
      { value: 'long', label: 'A considerably longer localized label' },
    ]);
    fixture.componentRef.setInput('value', value);

    return fixture;
  }

  function setGeometry(element: HTMLElement, geometry: Record<string, number>): void {
    for (const [property, value] of Object.entries(geometry)) {
      Object.defineProperty(element, property, { configurable: true, value });
    }
  }

  it('uses label-sized segments with the same radio semantics', async () => {
    const fixture = render('long');
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const track = element.querySelector<HTMLElement>('.track');

    expect(track?.classList).toContain('scrollable');
    expect(track?.style.getPropertyValue('--indicator-width')).not.toBe('');
    expect(element.querySelector<HTMLInputElement>('input:checked')?.value).toBe('long');
  });

  it('moves the indicator to the selected segment and scrolls it into view', async () => {
    const fixture = render('all');
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const track = element.querySelector<HTMLElement>('.track');
    const target = element.querySelectorAll<HTMLElement>('label')[1];

    expect(scrollTo).toHaveBeenCalledWith({ left: 0, behavior: 'auto' });

    if (!track || !target) {
      throw new Error('Expected a rendered track with two segments');
    }

    setGeometry(track, { clientWidth: 100, scrollLeft: 0 });
    setGeometry(target, { offsetLeft: 150, offsetWidth: 80 });
    fixture.componentRef.setInput('value', 'long');
    await fixture.whenStable();

    expect(track.style.getPropertyValue('--indicator-x')).toBe('150px');
    expect(track.style.getPropertyValue('--indicator-width')).toBe('80px');
    expect(track.classList).toContain('placed');
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 154, behavior: 'smooth' });
  });

  it('keeps the selected segment in view when the track is resized', async () => {
    let resized: (() => void) | undefined;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resized = callback;
        }
        observe(): void {}
        disconnect(): void {}
      },
    );

    try {
      const fixture = render('long');
      await fixture.whenStable();
      const element = fixture.nativeElement as HTMLElement;
      const track = element.querySelector<HTMLElement>('.track');
      const target = element.querySelectorAll<HTMLElement>('label')[1];

      if (!track || !target || !resized) {
        throw new Error('Expected an observed track with two segments');
      }

      // The filter wrapped onto a narrower row, so the selected label now ends past the view.
      setGeometry(track, { clientWidth: 120, scrollLeft: 0, scrollWidth: 300 });
      setGeometry(target, { offsetLeft: 60, offsetWidth: 200 });
      resized();

      expect(track.style.getPropertyValue('--indicator-x')).toBe('60px');
      expect(scrollTo).toHaveBeenLastCalledWith({ left: 164, behavior: 'smooth' });
      expect(track.classList).toContain('clipped-end');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('icon segmented control', () => {
  it('names icon segments with text and a tooltip while hiding the icon', async () => {
    TestBed.configureTestingModule({
      providers: [provideIcons({ lucideThermometer, lucideCloudRain })],
    });
    const fixture = TestBed.createComponent(SegmentedControl<string>);
    fixture.componentRef.setInput('name', 'measure');
    fixture.componentRef.setInput('label', 'Forecast view');
    fixture.componentRef.setInput('options', [
      { value: 'temperature', label: 'Temperature', icon: 'lucideThermometer' },
      { value: 'precipitation', label: 'Precipitation', icon: 'lucideCloudRain' },
    ]);
    fixture.componentRef.setInput('value', 'precipitation');
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const labels = [...element.querySelectorAll('label')];
    const tooltips = labels.map((label) => label.querySelector('.tooltip'));

    expect(labels.map((label) => label.hasAttribute('title'))).toEqual([false, false]);
    expect(
      labels.map((label) => label.querySelector('.visually-hidden')?.textContent?.trim()),
    ).toEqual(['Temperature', 'Precipitation']);
    expect(tooltips.map((tooltip) => tooltip?.textContent?.trim())).toEqual([
      'Temperature',
      'Precipitation',
    ]);
    expect(tooltips.map((tooltip) => tooltip?.getAttribute('aria-hidden'))).toEqual([
      'true',
      'true',
    ]);
    expect(element.querySelector('.indicator .tooltip')).toBeNull();
    expect(labels[0]?.querySelector('ng-icon')?.getAttribute('aria-hidden')).toBe('true');
    expect(labels[1]?.querySelector('input')?.checked).toBe(true);
  });

  it('dismisses tooltips with Escape anywhere until focus or the pointer enters again', async () => {
    TestBed.configureTestingModule({
      providers: [provideIcons({ lucideThermometer, lucideCloudRain })],
    });
    const fixture = TestBed.createComponent(SegmentedControl<string>);
    fixture.componentRef.setInput('name', 'measure');
    fixture.componentRef.setInput('label', 'Forecast view');
    fixture.componentRef.setInput('options', [
      { value: 'temperature', label: 'Temperature', icon: 'lucideThermometer' },
      { value: 'precipitation', label: 'Precipitation', icon: 'lucideCloudRain' },
    ]);
    fixture.componentRef.setInput('value', 'temperature');
    await fixture.whenStable();
    const track = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.track');
    const input = track?.querySelector('input');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await fixture.whenStable();
    const dismissed = track?.classList.contains('tooltips-dismissed');
    input?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    await fixture.whenStable();
    const afterFocus = track?.classList.contains('tooltips-dismissed');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await fixture.whenStable();
    track?.dispatchEvent(new Event('pointerenter'));
    await fixture.whenStable();

    expect(dismissed).toBe(true);
    expect(afterFocus).toBe(false);
    expect(track?.classList).not.toContain('tooltips-dismissed');
  });
});
