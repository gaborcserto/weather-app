import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { LanguageService } from '../../../language.service';
import { ForecastDay } from '../forecast.types';
import { ForecastChart } from './chart';

const days: ForecastDay[] = [
  {
    date: '2026-12-09',
    label: 'Wed',
    dateLabel: 'Dec 9',
    icon: 'rain',
    condition: 'Rain',
    maximum: 12,
    minimum: -3,
    precipitation: 1.5,
    probability: 80,
  },
  {
    date: '2026-12-10',
    label: 'Thu',
    dateLabel: 'Dec 10',
    icon: 'clear-day',
    condition: 'Clear',
    maximum: null,
    minimum: 2,
    precipitation: null,
    probability: null,
  },
];

async function render(language: 'en' | 'hu' = 'en', data: readonly ForecastDay[] = days) {
  TestBed.inject(LanguageService).setLanguage(language);
  const fixture = TestBed.createComponent(ForecastChart);
  fixture.componentRef.setInput('data', data);
  fixture.componentRef.setInput('measure', 'temperature');
  await fixture.whenStable();

  return fixture.nativeElement as HTMLElement;
}

function rows(element: HTMLElement): string[][] {
  return [...element.querySelectorAll('tbody tr')].map((row) =>
    [...row.children].map((cell) => cell.textContent?.trim() ?? ''),
  );
}

describe('ForecastChart', () => {
  it('lists every day in an accessible table without estimating missing values', async () => {
    const element = await render();

    expect(element.querySelector('summary')?.textContent).toContain('Forecast as a table');
    expect(
      [...element.querySelectorAll('thead th')].every(
        (cell) => cell.getAttribute('scope') === 'col',
      ),
    ).toBe(true);
    expect(element.querySelector('tbody th')?.getAttribute('scope')).toBe('row');
    expect(rows(element)).toEqual([
      ['Wed Dec 9', 'Rain', '12°C', '-3°C', '1.5 mm', '80%'],
      ['Thu Dec 10', 'Clear', 'Not available', '2°C', 'Not available', 'Not available'],
    ]);
  });

  it('formats numbers for the selected language', async () => {
    const element = await render('hu');

    expect(rows(element)[0]?.[4]).toBe('1,5 mm');
    expect(rows(element)[1]?.[2]).toBe('Nem érhető el');
  });

  it('marks table dates and values as machine-readable, leaving unavailable cells unmarked', async () => {
    const element = await render('hu');
    const [first, second] = element.querySelectorAll('tbody tr');
    const values = (row: Element | undefined) =>
      [...(row?.querySelectorAll('td') ?? [])].map(
        (cell) => cell.querySelector('data')?.getAttribute('value') ?? null,
      );

    expect(first?.querySelector('th time')?.getAttribute('datetime')).toBe('2026-12-09');
    expect(values(first)).toEqual([null, '12', '-3', '1.5', '80']);
    expect(values(second)).toEqual([null, null, '2', null, null]);
    expect(first?.querySelector('data[value="1.5"]')?.textContent).toBe('1,5 mm');
  });

  it('names the chart region and hides the canvas from assistive technology', async () => {
    const element = await render();
    const region = element.querySelector('.scroll');

    expect(region?.getAttribute('aria-label')).toBe(
      '2-day forecast chart: Temperature. The table below lists every value.',
    );
    expect(region?.getAttribute('tabindex')).toBe('0');
    expect(element.querySelector('canvas')?.getAttribute('aria-hidden')).toBe('true');
  });

  describe('table disclosure', () => {
    function disclosure(element: HTMLElement): HTMLDetailsElement {
      const details = element.querySelector('details');

      if (!details) {
        throw new Error('Missing table disclosure');
      }

      return details;
    }

    function summary(element: HTMLElement): HTMLElement {
      const control = disclosure(element).querySelector('summary');

      if (!control) {
        throw new Error('Missing disclosure summary');
      }

      return control;
    }

    it('uses the native disclosure, whose summary is the keyboard control, with a decorative chevron', async () => {
      const element = await render();
      const control = summary(element);

      expect(disclosure(element).firstElementChild).toBe(control);
      expect(control.hasAttribute('role')).toBe(false);
      expect(control.hasAttribute('tabindex')).toBe(false);
      expect(control.textContent?.trim()).toBe('Forecast as a table');
      const chevron = control.querySelector('ng-icon[name="lucideChevronDown"]');
      expect(chevron?.getAttribute('aria-hidden')).toBe('true');
      // The chevron is the row's last item, at its end.
      expect(control.lastElementChild).toBe(chevron);
    });

    it('starts collapsed and expands and collapses from the summary', async () => {
      const element = await render();

      expect(disclosure(element).open).toBe(false);

      summary(element).click();
      expect(disclosure(element).open).toBe(true);

      summary(element).click();
      expect(disclosure(element).open).toBe(false);
    });

    it('settles in the last requested state after rapid toggling and keeps its table intact', async () => {
      const element = await render();
      const before = rows(element);

      for (let toggle = 0; toggle < 7; toggle++) {
        summary(element).click();
      }

      expect(disclosure(element).open).toBe(true);
      expect(rows(element)).toEqual(before);
      expect(element.querySelectorAll('details table')).toHaveLength(1);
    });

    it.each([7, 14])('discloses every row of a %i-day forecast', async (count) => {
      const [template] = days;

      if (!template) {
        throw new Error('Missing forecast fixture');
      }

      const forecast = Array.from({ length: count }, (_, index): ForecastDay => ({
        ...template,
        date: `2026-12-${String(index + 1).padStart(2, '0')}`,
        dateLabel: `Dec ${index + 1}`,
      }));
      const element = await render('en', forecast);

      summary(element).click();

      expect(disclosure(element).open).toBe(true);
      expect(rows(element)).toHaveLength(count);
    });
  });
});
