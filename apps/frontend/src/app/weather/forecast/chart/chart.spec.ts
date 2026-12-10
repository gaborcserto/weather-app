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

async function render(language: 'en' | 'hu' = 'en') {
  TestBed.inject(LanguageService).setLanguage(language);
  const fixture = TestBed.createComponent(ForecastChart);
  fixture.componentRef.setInput('data', days);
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

  it('names the chart region and hides the canvas from assistive technology', async () => {
    const element = await render();
    const region = element.querySelector('.scroll');

    expect(region?.getAttribute('aria-label')).toBe(
      '2-day forecast chart: Temperature. The table below lists every value.',
    );
    expect(region?.getAttribute('tabindex')).toBe('0');
    expect(element.querySelector('canvas')?.getAttribute('aria-hidden')).toBe('true');
  });
});
