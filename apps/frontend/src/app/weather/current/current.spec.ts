import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import type { CurrentWeather } from '../../dashboard.types';
import { type Language, LanguageService } from '../../language.service';
import { SavedLocation } from '../../location/location';
import { CurrentWeatherPanel } from './current';

const weather: CurrentWeather = {
  location: 'Example city',
  date: { text: 'Monday', datetime: '2026-12-07' },
  time: { text: '10:30', datetime: '2026-12-07T09:30:00.000Z' },
  temperature: { text: '18°', value: '18' },
  apparentTemperature: { text: '−2°', value: '-2' },
  condition: { text: 'Cloudy', value: 'overcast' },
  icon: 'overcast',
  scene: 'overcast',
  particles: null,
  intensity: null,
  night: false,
  twilight: false,
  windDrift: 0,
  measurements: [],
  nameDays: 'Anna',
  holidays: ['Holiday'],
  extremes: { high: { text: '20°', value: '20' }, low: { text: '12°', value: '12' } },
};

const place: SavedLocation = {
  id: 'XX:1.0000:2.0000',
  name: 'Example city',
  country: 'Example country',
  countryCode: 'XX',
  latitude: 1,
  longitude: 2,
  timezone: null,
  administrativeAreas: [],
};

async function render(
  value: CurrentWeather,
  location: SavedLocation | null = null,
  language: Language = 'en',
): Promise<HTMLElement> {
  TestBed.inject(LanguageService).setLanguage(language);
  const fixture = TestBed.createComponent(CurrentWeatherPanel);
  fixture.componentRef.setInput('state', 'ready');
  fixture.componentRef.setInput('weather', value);
  fixture.componentRef.setInput('location', location);
  await fixture.whenStable();

  return fixture.nativeElement as HTMLElement;
}

describe('CurrentWeatherPanel', () => {
  it('lays out place, clock, reading, sky and calendar as direct regions of the hero', async () => {
    const element = await render(weather);
    const regions = [...(element.querySelector('.hero')?.children ?? [])].map(
      (child) => child.className,
    );

    expect(regions).toEqual([
      expect.stringContaining('scene'),
      'place',
      'clock',
      'reading',
      'sky',
      'calendar',
    ]);
  });

  it('places the favorite control last in the panel, outside the heading', async () => {
    const element = await render(weather, place);
    const hero = element.querySelector('.hero');

    expect(hero?.lastElementChild?.tagName).toBe('APP-FAVORITE-TOGGLE');
    expect(hero?.lastElementChild?.classList).toContain('favorite');
    expect(element.querySelector('.place app-favorite-toggle')).toBeNull();
    expect(element.querySelector('.holidays')?.textContent).toContain('Holiday');
  });

  it('credits OpenStreetMap only for a place named from the device position', async () => {
    const searched = await render(weather, place);

    expect(searched.querySelector('app-place-attribution')).toBeNull();

    TestBed.resetTestingModule();
    const located = await render(weather, { ...place, origin: 'position' });
    const link = located.querySelector<HTMLAnchorElement>('app-place-attribution a');

    expect(located.querySelector('app-place-attribution')?.textContent).toContain('OpenStreetMap');
    expect(link?.href).toBe('https://www.openstreetmap.org/copyright');
    expect(link?.rel).toBe('noopener noreferrer');
  });

  it('shows the place and date on the left and the labelled local time on the right', async () => {
    const element = await render(weather);

    expect(element.querySelector('.place h1')?.textContent).toBe('Example city');
    expect(element.querySelector('.place .date')?.textContent).toBe('Monday');
    expect(element.querySelector('.clock .label')?.textContent).toBe('Local time');
    expect(element.querySelector('.clock .time')?.textContent).toBe('10:30');
  });

  it('pairs the reading with the icon and spoken high and low, without pills', async () => {
    const element = await render(weather);
    const reading = element.querySelector('.hero > .reading');
    const sky = element.querySelector('.hero > .sky');

    expect(reading?.querySelector('.temperature')?.textContent).toBe('18°');
    expect(reading?.querySelector('.condition')?.textContent).toBe('Cloudy');
    expect(reading?.querySelector('.feels-like')?.textContent).toContain('−2°');
    expect(sky?.querySelector('.weather-icon')?.getAttribute('alt')).toBe('');
    expect(sky?.querySelector('.extremes')?.textContent?.replaceAll(/\s+/g, ' ').trim()).toBe(
      '↑High: 20°↓Low: 12°',
    );
    expect(sky?.querySelectorAll('.arrow[aria-hidden="true"]')).toHaveLength(2);
    expect(element.querySelector('.pill, .chip')).toBeNull();
  });

  it.each([
    ['a negative', '-2', '−2°', 'en', 'Feels like −2°'],
    ['a zero', '0', '0°', 'en', 'Feels like 0°'],
    ['a positive', '2', '2°', 'en', 'Feels like 2°'],
    ['a negative Hungarian', '-2', '−2°', 'hu', 'Hőérzet −2°'],
    ['a zero Hungarian', '0', '0°', 'hu', 'Hőérzet 0°'],
    ['a positive Hungarian', '2', '2°', 'hu', 'Hőérzet 2°'],
  ] as const)(
    'separates the feels-like label from %s value with a space',
    async (_case, value, text, language, expected) => {
      const element = await render(
        { ...weather, apparentTemperature: { text, value } },
        null,
        language,
      );

      expect(element.querySelector('.feels-like')?.textContent).toBe(expected);
    },
  );

  it('marks readings, dates and times with machine-readable values', async () => {
    const element = await render(weather);
    const temperature = element.querySelector('.reading > data.temperature');
    const feelsLike = element.querySelector('.feels-like data');
    const extremes = element.querySelector('dl.extremes');

    expect(temperature?.getAttribute('value')).toBe('18');
    expect(feelsLike?.getAttribute('value')).toBe('-2');
    expect(feelsLike?.textContent).toBe('−2°');
    expect(element.querySelector('.place > time.date')?.getAttribute('datetime')).toBe(
      '2026-12-07',
    );
    expect(element.querySelector('.reading > data.condition')?.getAttribute('value')).toBe(
      'overcast',
    );
    expect(element.querySelector('.feels-like dt')?.textContent?.trim()).toBe('Feels like');
    expect(element.querySelector('.feels-like dd > data')).toBe(feelsLike);
    expect(element.querySelector('.hero p.date, .hero p.condition, .hero p.feels-like')).toBeNull();
    expect(element.querySelector('.clock time')?.getAttribute('datetime')).toBe(
      '2026-12-07T09:30:00.000Z',
    );
    expect(
      [...(extremes?.querySelectorAll('dt') ?? [])].map((term) => term.textContent?.trim()),
    ).toEqual(['↑High:', '↓Low:']);
    expect(
      [...(extremes?.querySelectorAll('dd > data') ?? [])].map((value) =>
        value.getAttribute('value'),
      ),
    ).toEqual(['20', '12']);
  });

  it('omits the extremes when either is missing', async () => {
    const element = await render({ ...weather, extremes: undefined });

    expect(element.querySelector('.extremes')).toBeNull();
  });

  it('lists name days and every holiday in the calendar region', async () => {
    const element = await render({ ...weather, holidays: ['First holiday', 'Second holiday'] });
    const calendar = element.querySelector('.calendar');

    expect(calendar?.querySelector('.name-days .names')?.textContent).toBe('Anna');
    expect(
      [...(calendar?.querySelectorAll('.holidays li') ?? [])].map((item) => item.textContent),
    ).toEqual(['First holiday', 'Second holiday']);
  });

  it('reserves no space for a missing calendar group', async () => {
    const holidaysOnly = await render({ ...weather, nameDays: undefined });

    expect(holidaysOnly.querySelector('.name-days')).toBeNull();
    expect(holidaysOnly.querySelector('.holidays')).not.toBeNull();

    TestBed.resetTestingModule();
    const nameDaysOnly = await render({ ...weather, holidays: [] });

    expect(nameDaysOnly.querySelector('.holidays')).toBeNull();
    expect(nameDaysOnly.querySelector('.name-days')).not.toBeNull();

    TestBed.resetTestingModule();
    const none = await render({ ...weather, nameDays: undefined, holidays: undefined });

    expect(none.querySelector('.calendar')).toBeNull();
  });

  it('keeps long personal names unchanged', async () => {
    const names = 'Bertalan, Hermina, Kristóf, Szilveszter, Zsófia-Margit';
    const element = await render({ ...weather, nameDays: names });

    expect(element.querySelector('.names')?.textContent).toBe(names);
  });
});
