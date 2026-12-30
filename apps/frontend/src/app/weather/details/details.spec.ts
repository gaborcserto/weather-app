import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import type { CurrentWeather } from '../../dashboard.types';
import { sunArcPoint } from './arc-geometry';
import { WeatherDetails } from './details';
import { UV_GAUGE_BANDS } from './measurement-scales';
import type { Measurement } from './measurements';
import { BAND_OVERLAP, gaugeSegments, sparkline, windArrowRotation } from './visual-geometry';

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
    caption: 'Southwest',
    directionDegrees: 225,
    notes: [{ key: 'gusts', text: 'Gusts 25 km/h' }],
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
    value: '9h 47m',
    unit: null,
    solar: {
      phase: 'day',
      polar: false,
      progress: 0.25,
      endpoints: [
        { name: 'Sunrise', time: { text: '07:12', datetime: '2026-12-07T06:12:00.000Z' } },
        { name: 'Sunset', time: { text: '16:59', datetime: '2026-12-07T15:59:00.000Z' } },
      ],
      duration: { label: 'Daylight', value: '9h 47m' },
      countdown: null,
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

  it('draws recent pressure as a sparkline and states the tendency in words', async () => {
    const element = await render(weather(cards));
    const pressure = element.querySelector('[data-kind="pressure"]');
    const marker = pressure?.querySelector('.spark .marker');

    expect(pressure?.querySelector('.caption')?.textContent).toBe('Falling');
    expect(pressure?.querySelector('.notes p')?.textContent).toBe('-2 hPa over the last 3 hours');
    expect(pressure?.querySelector('.spark-line')?.getAttribute('d')).toBe('M8 13L50 18L92 23');
    expect([marker?.getAttribute('cx'), marker?.getAttribute('cy')]).toEqual(['92', '23']);
    expect(pressure?.querySelector('.scale')).toBeNull();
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

  it('keeps a neutral scale with the marker when there is no recent history', async () => {
    const element = await render(
      weather(withCard('pressure', (card) => ({ ...card, caption: null, notes: [], history: [] }))),
    );
    const pressure = element.querySelector('[data-kind="pressure"]');
    const marker = pressure?.querySelector('.scale .marker');

    expect(pressure?.querySelector('.spark, .caption, .notes')).toBeNull();
    expect(pressure?.querySelector('.band.neutral')).not.toBeNull();
    expect(marker?.getAttribute('cx')).toBe('40');
    expect(marker?.getAttribute('cy')).toBe('6');
  });

  // The small cloud's outline spans y 14 (top of its largest lobe) to 64 (its flat base).
  it.each([0, 0.25, 0.5, 0.62, 0.75, 1])(
    'fills the cloud from its base up to %d of its height, with no category caption',
    async (fraction) => {
      const element = await render(
        weather(
          withCard('cloud-cover', (card) => ({
            ...card,
            value: String(fraction * 100),
            machineValue: String(fraction * 100),
            caption: null,
            fraction,
          })),
        ),
      );
      const cloud = element.querySelector('[data-kind="cloud-cover"]');
      const fill = cloud?.querySelector<SVGPathElement>('.cloud .accent-fill');
      const clipId = fill?.getAttribute('clip-path')?.match(/^url\(#(.+)\)$/)?.[1];
      const rect = cloud?.querySelector(`clipPath[id="${clipId}"] rect`);
      const edge = Number(rect?.getAttribute('y'));
      const level = (64 - edge) / (64 - 14);

      expect(cloud?.querySelector('.caption')).toBeNull();
      expect(level).toBeCloseTo(fraction, 10);
      expect(cloud?.querySelectorAll('.cloud .track-fill, .cloud .outline')).toHaveLength(2);
    },
  );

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

  it('draws no progress arc at 0% and a full ring at 100%', async () => {
    const chance = (value: number) =>
      weather(
        withCard('precipitation', (card) => ({
          ...card,
          chance: value / 100,
          chancePercent: { text: `${value}%`, value: String(value) },
        })),
      );

    const none = await render(chance(0));
    const full = await render(chance(100));

    expect(none.querySelector('[data-kind="precipitation"] .ring-track')).not.toBeNull();
    expect(none.querySelector('[data-kind="precipitation"] .ring-fill')).toBeNull();
    expect(
      full
        .querySelector('[data-kind="precipitation"] .ring-fill')
        ?.getAttribute('stroke-dasharray'),
    ).toBe('100 100');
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

  it('renders the sun card with its labelled period duration and named arc endpoints', async () => {
    const element = await render(weather(cards));
    const sun = element.querySelector('[data-kind="sun"]');

    expect(sun?.querySelector('.duration')?.textContent).toBe('Daylight9h 47m');
    expect(sun?.querySelector('app-sun-path')).not.toBeNull();
    expect([...(sun?.querySelectorAll('dt') ?? [])].map((term) => term.textContent)).toEqual([
      'Daylight',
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
    const marker = element.querySelector('[data-kind="uv"] .scale .marker');

    expect(marker?.getAttribute('cx')).toBe('0');
    expect(marker?.getAttribute('cy')).toBe('6');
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

  it('centres the wind compass under the reading with its gusts and bearing below', async () => {
    const element = await render(weather(cards));
    const wind = element.querySelector('[data-kind="wind"]');

    expect(wind?.querySelector('.body .compass')).not.toBeNull();
    expect(wind?.querySelector('.visual-footer')).toBeNull();
    expect(wind?.querySelector('.notes .compass')).toBeNull();
    expect(wind?.querySelector('.notes')?.textContent).toContain('Gusts');
    // The template formatter leaves whitespace around each letter, which SVG text does not draw.
    expect(
      [...(wind?.querySelectorAll('.cardinal') ?? [])].map((label) => label.textContent?.trim()),
    ).toEqual(['N', 'E', 'S', 'W']);
  });

  it('shows a hub instead of an arrow when the wind has no stated direction', async () => {
    const element = await render(
      weather(withCard('wind', (card) => ({ ...card, directionDegrees: null, caption: null }))),
    );
    const wind = element.querySelector('[data-kind="wind"]');

    expect(wind?.querySelector('.compass g')).toBeNull();
    expect(wind?.querySelector('.compass .hub')).not.toBeNull();
  });

  it('labels the humidity bar ends, the UV range and the air-quality category extremes, but not the pressure fallback', async () => {
    const element = await render(weather(cards));
    const ends = (kind: string) =>
      [...(element.querySelectorAll(`[data-kind="${kind}"] .ends span`) ?? [])].map(
        (label) => label.textContent,
      );

    expect(ends('humidity')).toEqual(['0%', '100%']);
    expect(ends('uv')).toEqual(['0', '11+']);
    expect(ends('air-quality')).toEqual(['Good', 'Extremely poor']);
    expect(ends('pressure')).toEqual([]);
  });

  it('fills the humidity bar to the reported percentage', async () => {
    const element = await render(weather(cards));
    const fill = element.querySelector<HTMLElement>('[data-kind="humidity"] .meter-fill');

    expect(fill?.style.inlineSize).toBe('72%');
    expect(element.querySelector('[data-kind="humidity"] .body .meter')).not.toBeNull();
  });

  it('places the daylight duration in the card body rather than its header', async () => {
    const element = await render(weather(cards));
    const sun = element.querySelector('[data-kind="sun"]');

    expect(sun?.querySelector('.header .duration')).toBeNull();
    expect(sun?.querySelector('.duration dt')?.textContent).toBe('Daylight');
    expect(sun?.querySelector('.duration dd')?.textContent).toBe('9h 47m');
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

  it('moves along the sun arc from the left horizon through the zenith to the right horizon', () => {
    expect(sunArcPoint(0).x).toBeCloseTo(10);
    expect(sunArcPoint(0).y).toBeCloseTo(62);
    expect(sunArcPoint(0.5).x).toBeCloseTo(120);
    expect(sunArcPoint(0.5).y).toBeCloseTo(10);
    expect(sunArcPoint(1).x).toBeCloseTo(230);
    expect(sunArcPoint(1).y).toBeCloseTo(62);
    expect(sunArcPoint(1.4)).toEqual(sunArcPoint(1));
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

    expect(small?.line).toBe('M8 20.5L92 15.5');
    expect(large?.line).toBe('M8 28L50 8L92 18');
    expect(large?.area).toBe('M8 28L50 8L92 18L92 28L8 28Z');
    expect(large?.end).toEqual({ x: 92, y: 18 });
  });

  it('places every category boundary at its threshold, with no gap between bands', () => {
    const segments = gaugeSegments(UV_GAUGE_BANDS);

    expect(segments.map(({ step }) => step)).toEqual([1, 2, 3, 4, 5]);
    [0, 2.5, 5.5, 7.5, 10.5].forEach((threshold, index) =>
      expect(segments[index]?.start).toBeCloseTo((threshold / 11) * 100),
    );

    // Each band runs under the next one by the overlap, so the next band's start is the boundary.
    segments.slice(0, -1).forEach((current, index) => {
      expect(current.start + current.width - BAND_OVERLAP).toBeCloseTo(
        segments[index + 1]?.start ?? 0,
      );
    });
  });

  it('covers the bar from its first threshold to its end, and the narrowest band keeps its width', () => {
    const segments = gaugeSegments(UV_GAUGE_BANDS);
    const last = segments.at(-1);

    expect(segments[0]?.start).toBe(0);
    expect((last?.start ?? 0) + (last?.width ?? 0) - BAND_OVERLAP).toBeCloseTo(100);
    expect(last?.width).toBeCloseTo((0.5 / 11) * 100 + BAND_OVERLAP);
  });
});
