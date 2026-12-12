import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import type { CurrentWeather } from '../../dashboard.types';
import { arcPoint } from './arc-geometry';
import { WeatherDetails } from './details';
import { UV_GAUGE_BANDS } from './measurement-scales';
import { gaugeSegments, sparkline, windArrowRotation } from './measurement-visual';
import type { Measurement } from './measurements';

const base = {
  machineValue: null,
  caption: null,
  notes: [],
  notesTitle: null,
  step: null,
} as const;
const cards: Measurement[] = [
  {
    ...base,
    kind: 'humidity',
    label: 'Humidity',
    icon: 'lucideDroplets',
    value: '72',
    machineValue: '72',
    unit: '%',
    notes: [{ key: 'dew-point', text: 'Dew point 1°' }],
    fraction: 0.72,
  },
  {
    ...base,
    kind: 'wind',
    label: 'Wind',
    icon: 'lucideWind',
    value: '14',
    machineValue: '14',
    unit: 'km/h',
    directionDegrees: 225,
  },
  {
    ...base,
    kind: 'uv',
    label: 'UV index',
    icon: 'lucideSun',
    value: '0',
    machineValue: '0',
    unit: null,
    caption: 'Low',
    step: 1,
    fraction: 0,
  },
  {
    ...base,
    kind: 'cloud-cover',
    label: 'Cloud cover',
    icon: 'lucideCloud',
    value: null,
    unit: '%',
    fraction: null,
  },
  {
    ...base,
    kind: 'pressure',
    label: 'Pressure',
    icon: 'lucideGauge',
    value: '1,013',
    machineValue: '1013',
    unit: 'hPa',
    caption: 'Falling',
    notes: [{ key: 'change', text: '-2 hPa over the last 3 hours' }],
    fraction: 0.4,
    history: [
      { share: 0, pressure: 1015 },
      { share: 0.5, pressure: 1014 },
      { share: 1, pressure: 1013 },
    ],
  },
  {
    ...base,
    kind: 'precipitation',
    label: 'Precipitation',
    icon: 'lucideCloudRain',
    value: '0.4',
    machineValue: '0.4',
    unit: 'mm',
    caption: 'Last 15 min',
    notes: [{ key: 'total', text: 'Total 1.2 mm' }],
    notesTitle: 'Today’s forecast',
    chance: 0.6,
    chancePercent: { text: '60%', value: '60' },
    chanceDescription: 'Maximum hourly precipitation probability today: 60%',
  },
  {
    ...base,
    kind: 'air-quality',
    label: 'Air quality',
    icon: 'lucideLeaf',
    value: '47',
    machineValue: '47',
    unit: 'European AQI',
    caption: 'Moderate',
    step: 3,
    fraction: 0.47,
  },
  {
    ...base,
    kind: 'sun',
    label: 'Sunrise & sunset',
    icon: 'lucideSunrise',
    value: '9h 47m daylight',
    unit: null,
    solar: {
      phase: 'day',
      polar: false,
      progress: 0.25,
      endpoints: [
        { name: 'Sunrise', time: { text: '07:12', datetime: '2026-12-07T06:12:00.000Z' } },
        { name: 'Sunset', time: { text: '16:59', datetime: '2026-12-07T15:59:00.000Z' } },
      ],
      summary: '9h 47m daylight',
      description: 'A quarter of the daylight has passed',
    },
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

/** The sample cards with one card replaced by a variant of itself. */
function withCard<K extends Measurement['kind']>(
  kind: K,
  change: (card: Measurement & { readonly kind: K }) => Measurement,
): Measurement[] {
  return cards.map((card) =>
    card.kind === kind ? change(card as Measurement & { readonly kind: K }) : card,
  );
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

  it('gives each reading its unlocalized number and none to unavailable ones', async () => {
    const element = await render(weather(cards));
    const readings = [...element.querySelectorAll('li.card')].map((card) => [
      card.getAttribute('data-kind'),
      card.querySelector('data.value')?.getAttribute('value') ?? null,
    ]);

    expect(readings).toEqual([
      ['humidity', '72'],
      ['wind', '14'],
      ['uv', '0'],
      ['cloud-cover', null],
      ['pressure', '1013'],
      ['precipitation', '0.4'],
      ['air-quality', '47'],
      ['sun', null],
    ]);
    expect(element.querySelector('.ring-value')?.getAttribute('value')).toBe('60');
    expect(element.querySelector('data:not([value])')).toBeNull();
  });

  it('states gauge categories in text alongside their colour step', async () => {
    const element = await render(weather(cards));
    const quality = element.querySelector('[data-kind="air-quality"]');

    expect(quality?.getAttribute('data-step')).toBe('3');
    expect(quality?.querySelector('.caption.rated')?.textContent).toBe('Moderate');
    expect(quality?.querySelector('.band.current')?.getAttribute('data-step')).toBe('3');
    expect(element.querySelector('[data-kind="wind"]')?.hasAttribute('data-step')).toBe(false);
  });

  it('marks every card with its kind for layout', async () => {
    const element = await render(weather(cards));
    const kinds = [...element.querySelectorAll('li.card')].map((card) =>
      card.getAttribute('data-kind'),
    );

    expect(kinds).toEqual(cards.map(({ kind }) => kind));
    expect(element.querySelector('[data-surface]')).toBeNull();
  });

  it('draws recent pressure as a sparkline and states the tendency in words', async () => {
    const element = await render(weather(cards));
    const pressure = element.querySelector('[data-kind="pressure"]');
    const marker = pressure?.querySelector('.sparkline .marker');

    expect(pressure?.querySelector('.caption')?.textContent).toBe('Falling');
    expect(pressure?.querySelector('.notes p')?.textContent).toBe('-2 hPa over the last 3 hours');
    expect(pressure?.querySelector('.spark-line')?.getAttribute('d')).toBe('M9 19L50 29L91 39');
    expect([marker?.getAttribute('cx'), marker?.getAttribute('cy')]).toEqual(['91', '39']);
    expect(pressure?.querySelector('.arc-track')).toBeNull();
  });

  it('keeps a note element when its text changes, as on a language switch', async () => {
    const fixture = TestBed.createComponent(WeatherDetails);
    fixture.componentRef.setInput('weather', weather(cards));
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const note = element.querySelector('[data-kind="humidity"] .notes p');

    fixture.componentRef.setInput(
      'weather',
      weather(
        withCard('humidity', (card) => ({
          ...card,
          notes: [{ key: 'dew-point', text: 'Harmatpont 1°' }],
        })),
      ),
    );
    await fixture.whenStable();

    expect(element.querySelector('[data-kind="humidity"] .notes p')).toBe(note);
    expect(note?.textContent).toBe('Harmatpont 1°');
  });

  it('keeps the plain pressure dial when there is no recent history', async () => {
    const element = await render(
      weather(withCard('pressure', (card) => ({ ...card, caption: null, notes: [], history: [] }))),
    );
    const pressure = element.querySelector('[data-kind="pressure"]');
    const marker = pressure?.querySelector('.arc .marker');

    expect(pressure?.querySelector('.sparkline, .caption, .notes')).toBeNull();
    expect(pressure?.querySelector('.arc-track')).not.toBeNull();
    expect(Number(marker?.getAttribute('cx'))).toBeCloseTo(arcPoint(0.4).x);
    expect(Number(marker?.getAttribute('cy'))).toBeCloseTo(arcPoint(0.4).y);
  });

  it.each([
    [0, 'Clear', 'inset(100% 0'],
    [0.4, 'Partly cloudy', 'inset(60% 0'],
    [1, 'Overcast', 'inset(0% 0'],
  ])('fills the cloud from the bottom to %d of its height', async (fraction, caption, inset) => {
    const element = await render(
      weather(
        withCard('cloud-cover', (card) => ({
          ...card,
          value: String(fraction * 100),
          machineValue: String(fraction * 100),
          caption,
          fraction,
        })),
      ),
    );
    const cloud = element.querySelector('[data-kind="cloud-cover"]');
    const fill = cloud?.querySelector<SVGPathElement>('.cloud .accent-fill');

    expect(cloud?.querySelector('.caption')?.textContent).toBe(caption);
    // The browser may shorten the repeated zero insets.
    expect(fill?.style.clipPath.startsWith(inset)).toBe(true);
    expect(cloud?.querySelectorAll('.cloud .track-fill, .cloud .outline')).toHaveLength(2);
  });

  it('separates the precipitation amount from the labelled chance indicator', async () => {
    const element = await render(weather(cards));
    const precipitation = element.querySelector('[data-kind="precipitation"]');

    expect(precipitation?.querySelector('.value')?.textContent?.trim()).toBe('0.4 mm');
    expect(precipitation?.querySelector('.ring-fill')?.getAttribute('stroke-dasharray')).toBe(
      '60 100',
    );
    expect(precipitation?.querySelector('.ring-value')?.textContent).toBe('60%');
    expect(precipitation?.querySelector('.ring-name')?.textContent).toBe('Chance');
    expect(precipitation?.querySelector('.caption')?.textContent).toBe('Last 15 min');
    expect(
      [...(precipitation?.querySelectorAll('.notes p') ?? [])].map((note) => note.textContent),
    ).toEqual(['Today’s forecast', 'Total 1.2 mm']);
    expect(precipitation?.querySelector('.notes p')?.classList).toContain('notes-title');
    expect(precipitation?.querySelector('.notes [role=img]')?.getAttribute('aria-label')).toBe(
      'Maximum hourly precipitation probability today: 60%',
    );
    expect(precipitation?.querySelector('.body .ring')).toBeNull();
  });

  it('keeps the forecast visible when the measured precipitation is unavailable', async () => {
    const element = await render(
      weather(
        withCard('precipitation', (card) => ({
          ...card,
          value: null,
          machineValue: null,
          caption: null,
        })),
      ),
    );
    const precipitation = element.querySelector('[data-kind="precipitation"]');

    expect(precipitation?.querySelector('.missing')?.textContent).toBe('Not available');
    expect(precipitation?.querySelector('.notes [role=img]')?.getAttribute('aria-label')).toBe(
      'Maximum hourly precipitation probability today: 60%',
    );
    expect(precipitation?.querySelector('.notes')?.textContent).toContain('Total 1.2 mm');
  });

  it('renders the sun card with its period summary and named arc endpoints', async () => {
    const element = await render(weather(cards));
    const sun = element.querySelector('[data-kind="sun"]');

    expect(sun?.querySelector('.summary')?.textContent).toBe('9h 47m daylight');
    expect(sun?.querySelector('app-sun-path')).not.toBeNull();
    expect([...(sun?.querySelectorAll('dt') ?? [])].map((term) => term.textContent)).toEqual([
      'Sunrise',
      'Sunset',
    ]);
    expect(sun?.querySelector('.visually-hidden')?.textContent).toBe(
      'A quarter of the daylight has passed',
    );
  });

  it('marks missing measurements as unavailable without a value or visual', async () => {
    const element = await render(weather(cards));
    const cloud = element.querySelector('[data-kind="cloud-cover"]');

    expect([...(cloud?.classList ?? [])]).toEqual(['card', 'unavailable']);
    expect(cloud?.querySelector('.missing')?.textContent).toBe('Not available');
    expect(cloud?.querySelector('.notes')).toBeNull();
    expect(cloud?.querySelector('.value, app-measurement-visual')).toBeNull();
  });

  it('marks a measured zero UV index at the start of the low band', async () => {
    const element = await render(weather(cards));
    const marker = element.querySelector('[data-kind="uv"] .arc .marker');

    expect(marker?.getAttribute('cx')).toBe('10');
    expect(marker?.getAttribute('cy')).toBe('50');
    expect(element.querySelector('[data-kind="uv"] .band.current')?.getAttribute('data-step')).toBe(
      '1',
    );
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

  it('draws a sparkline only from at least two values', () => {
    expect(sparkline([])).toBeNull();
    expect(sparkline([{ share: 1, pressure: 1013 }])).toBeNull();
  });

  it('keeps small changes nearly flat and stretches larger ones over the box', () => {
    const small = sparkline([
      { share: 0, pressure: 1012 },
      { share: 1, pressure: 1013 },
    ]);
    const large = sparkline([
      { share: 0, pressure: 1000 },
      { share: 0.5, pressure: 1010 },
      { share: 1, pressure: 1005 },
    ]);

    expect(small?.line).toBe('M9 34L91 24');
    expect(large?.line).toBe('M9 49L50 9L91 29');
    expect(large?.area).toBe('M9 49L50 9L91 29L91 49L9 49Z');
    expect(large?.end).toEqual({ x: 91, y: 29 });
  });

  it('lays category segments end to end with a small gap between neighbours', () => {
    const segments = gaugeSegments(UV_GAUGE_BANDS);

    expect(segments.map(({ step }) => step)).toEqual([1, 2, 3, 4, 5]);
    expect(segments[0]).toEqual({ offset: 0, length: (2.5 / 11) * 100 - 1.5, step: 1 });
    expect(segments.at(-1)?.offset).toBeCloseTo((10.5 / 11) * 100);
    expect(segments.at(-1)?.length).toBeCloseTo((0.5 / 11) * 100);
  });
});
