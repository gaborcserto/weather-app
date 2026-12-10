import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import type { CurrentWeather } from '../../dashboard.types';
import { WeatherDetails } from './details';
import { UV_GAUGE_BANDS } from './measurement-scales';
import { arcPoint, gaugeSegments, windArrowRotation } from './measurement-visual';
import type { Measurement } from './measurements';

const base = { caption: null, notes: [], level: null } as const;
const cards: Measurement[] = [
  {
    ...base,
    kind: 'humidity',
    label: 'Humidity',
    icon: 'lucideDroplets',
    value: '72',
    unit: '%',
    notes: ['Dew point 1°'],
    fraction: 0.72,
  },
  {
    ...base,
    kind: 'wind',
    label: 'Wind',
    icon: 'lucideWind',
    value: '14',
    unit: 'km/h',
    directionDegrees: 225,
  },
  {
    ...base,
    kind: 'uv',
    label: 'UV index',
    icon: 'lucideSun',
    value: '0',
    unit: null,
    caption: 'Low',
    level: 1,
    fraction: 0,
  },
  {
    ...base,
    kind: 'visibility',
    label: 'Visibility',
    icon: 'lucideEye',
    value: null,
    unit: 'km',
  },
  {
    ...base,
    kind: 'pressure',
    label: 'Pressure',
    icon: 'lucideGauge',
    value: '1,013',
    unit: 'hPa',
    fraction: 0.4,
    scaleLabels: ['Low', 'High'],
  },
  {
    ...base,
    kind: 'precipitation',
    label: 'Precipitation',
    icon: 'lucideCloudRain',
    value: '0.4',
    unit: 'mm',
    notes: ['Hourly chance up to 60%', 'Today 1.2 mm'],
    chance: 0.6,
  },
  {
    ...base,
    kind: 'air-quality',
    label: 'Air quality',
    icon: 'lucideLeaf',
    value: '47',
    unit: 'European AQI',
    caption: 'Moderate',
    level: 3,
    fraction: 0.47,
  },
];

function weather(measurements: readonly Measurement[]): CurrentWeather {
  return {
    location: 'Budapest',
    date: null,
    time: null,
    temperature: null,
    apparentTemperature: null,
    condition: null,
    icon: null,
    scene: null,
    particles: null,
    intensity: null,
    night: false,
    twilight: false,
    windDrift: 0,
    measurements,
  };
}

async function render(value: CurrentWeather | null): Promise<HTMLElement> {
  const fixture = TestBed.createComponent(WeatherDetails);
  fixture.componentRef.setInput('weather', value);
  await fixture.whenStable();

  return fixture.nativeElement as HTMLElement;
}

describe('WeatherDetails', () => {
  it('lists measurements under a visually hidden heading with decorative visuals', async () => {
    const element = await render(weather(cards));
    const heading = element.querySelector('h2');
    const items = element.querySelectorAll('li.card');

    expect(heading?.classList).toContain('visually-hidden');
    expect(heading?.textContent).toBe('Weather details');
    expect(items).toHaveLength(cards.length);
    expect([...element.querySelectorAll('h3')].map((label) => label.textContent?.trim())).toEqual(
      cards.map(({ label }) => label),
    );
    for (const visual of element.querySelectorAll('app-measurement-visual')) {
      expect(visual.getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('attaches percent to its number and separates other units', async () => {
    const element = await render(weather(cards));
    const value = (kind: string) =>
      element.querySelector(`[data-kind="${kind}"] .value`)?.textContent?.trim();

    expect(value('humidity')).toBe('72%');
    expect(value('wind')).toBe('14 km/h');
    expect(value('air-quality')).toBe('47 European AQI');
  });

  it('states risk categories in text alongside their level colour', async () => {
    const element = await render(weather(cards));
    const quality = element.querySelector('[data-kind="air-quality"]');

    expect(quality?.getAttribute('data-level')).toBe('3');
    expect(quality?.querySelector('.caption.rated')?.textContent).toBe('Moderate');
    expect(quality?.querySelector('.band.current')?.getAttribute('data-level')).toBe('3');
  });

  it('marks every card with its kind, which selects the accent colour', async () => {
    const element = await render(weather(cards));
    const kinds = [...element.querySelectorAll('li.card')].map((card) =>
      card.getAttribute('data-kind'),
    );

    expect(kinds).toEqual(cards.map(({ kind }) => kind));
    expect(element.querySelector('[data-surface]')).toBeNull();
  });

  it('labels the pressure scale in words rather than technical units', async () => {
    const element = await render(weather(cards));
    const pressure = element.querySelector('[data-kind="pressure"]');

    expect(
      [...(pressure?.querySelectorAll('.ends span') ?? [])].map((end) => end.textContent),
    ).toEqual(['Low', 'High']);
    expect(pressure?.querySelector<HTMLElement>('.scale .marker')?.style.insetInlineStart).toBe(
      '40%',
    );
  });

  it('keeps precipitation units and period, with the hourly chance bar captioned first', async () => {
    const element = await render(weather(cards));
    const precipitation = element.querySelector('[data-kind="precipitation"]');

    expect(precipitation?.querySelector('.value')?.textContent?.trim()).toBe('0.4 mm');
    expect(precipitation?.querySelector<HTMLElement>('.bar .fill')?.style.inlineSize).toBe('60%');
    expect(
      [...(precipitation?.querySelectorAll('.notes p') ?? [])].map((note) => note.textContent),
    ).toEqual(['Hourly chance up to 60%', 'Today 1.2 mm']);
  });

  it('marks missing measurements as unavailable without a value or visual', async () => {
    const element = await render(weather(cards));
    const visibility = element.querySelector('[data-kind="visibility"]');

    expect([...(visibility?.classList ?? [])]).toEqual(['card', 'unavailable']);
    expect(visibility?.querySelector('.missing')?.textContent).toBe('Not available');
    expect(visibility?.querySelector('.notes')).toBeNull();
    expect(visibility?.querySelector('.value, app-measurement-visual')).toBeNull();
  });

  it('marks a measured zero UV index at the start of the low band', async () => {
    const element = await render(weather(cards));
    const marker = element.querySelector('[data-kind="uv"] .arc .marker');

    expect(marker?.getAttribute('cx')).toBe('10');
    expect(marker?.getAttribute('cy')).toBe('50');
    expect(
      element.querySelector('[data-kind="uv"] .band.current')?.getAttribute('data-level'),
    ).toBe('1');
  });

  it('rotates the wind arrow towards where the wind blows', async () => {
    const element = await render(weather(cards));

    expect(element.querySelector('[data-kind="wind"] .compass g')?.getAttribute('transform')).toBe(
      'rotate(45 50 50)',
    );
  });

  it('shows the empty state without weather', async () => {
    const element = await render(null);

    expect(element.querySelector('ul')).toBeNull();
    expect(element.querySelector('app-panel-status')).not.toBeNull();
  });
});

describe('measurement visual geometry', () => {
  it('points the wind arrow downwind of the reported source', () => {
    expect(windArrowRotation(0)).toBe(180);
    expect(windArrowRotation(90)).toBe(270);
    expect(windArrowRotation(270)).toBe(90);
  });

  it('moves along the arc from the left horizon through the zenith to the right horizon', () => {
    expect(arcPoint(0)).toEqual({ x: 10, y: 50 });
    expect(arcPoint(0.5).x).toBeCloseTo(50);
    expect(arcPoint(0.5).y).toBeCloseTo(10);
    expect(arcPoint(1).x).toBeCloseTo(90);
    expect(arcPoint(1.4)).toEqual(arcPoint(1));
  });

  it('lays category segments end to end with a small gap between neighbours', () => {
    const segments = gaugeSegments(UV_GAUGE_BANDS);

    expect(segments.map(({ level }) => level)).toEqual([1, 3, 4, 5, 6]);
    expect(segments[0]).toEqual({ offset: 0, length: (2.5 / 11) * 100 - 1.5, level: 1 });
    expect(segments.at(-1)?.offset).toBeCloseTo((10.5 / 11) * 100);
    expect(segments.at(-1)?.length).toBeCloseTo((0.5 / 11) * 100);
  });
});
