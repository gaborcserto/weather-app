import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { SUN_ARC_PATH, sunArcPoint } from './arc-geometry';
import type { SolarView } from './measurements';
import { SunPath } from './sun-path';

const day: SolarView = {
  phase: 'day',
  polar: false,
  progress: 0.5,
  endpoints: [
    { name: 'Sunrise', time: { text: '07:20', datetime: '2026-12-07T06:20:00.000Z' } },
    { name: 'Sunset', time: { text: '15:50', datetime: '2026-12-07T14:50:00.000Z' } },
  ],
  duration: { label: 'Daylight', value: '8h 30m' },
  countdown: null,
  description: '50% of daylight passed',
};

// The elapsed stroke ends where the marker sits, so its end point is read from its path data.
function elapsedEnd(element: HTMLElement): { x: number; y: number } | null {
  const data = element.querySelector('.elapsed')?.getAttribute('d');

  if (!data) {
    return null;
  }

  const [x, y] = data.split(' ').slice(-2).map(Number);

  return { x: x ?? Number.NaN, y: y ?? Number.NaN };
}

async function render(solar: SolarView): Promise<HTMLElement> {
  const fixture = TestBed.createComponent(SunPath);
  fixture.componentRef.setInput('solar', solar);
  await fixture.whenStable();

  return fixture.nativeElement as HTMLElement;
}

describe('SunPath', () => {
  it('places the sun at the elapsed share with a solid elapsed and dashed remaining arc', async () => {
    const element = await render(day);
    const icon = element.querySelector<HTMLImageElement>('img.body');

    expect(icon?.getAttribute('src')).toContain('clear-day');
    expect(icon?.getAttribute('alt')).toBe('');
    expect(icon?.style.left).toBe('50%');
    expect(Number.parseFloat(icon?.style.top ?? '')).toBeCloseTo((10 / 72) * 100);
    const end = elapsedEnd(element);
    const marker = sunArcPoint(0.5);

    expect(end?.x).toBeCloseTo(marker.x, 1);
    expect(end?.y).toBeCloseTo(marker.y, 1);
    expect(element.querySelector('.remaining')).not.toBeNull();
    expect([...element.querySelectorAll('.time')].map((time) => time.textContent)).toEqual([
      '07:20',
      '15:50',
    ]);
    expect(
      [...element.querySelectorAll('.time time')].map((time) => time.getAttribute('datetime')),
    ).toEqual(['2026-12-07T06:20:00.000Z', '2026-12-07T14:50:00.000Z']);
  });

  it('marks the arc figure with its phase while both phases share one elapsed arc element', async () => {
    const daytime = await render(day);
    const nighttime = await render({ ...day, phase: 'night' });

    expect(daytime.querySelector('.figure')?.getAttribute('data-phase')).toBe('day');
    expect(nighttime.querySelector('.figure')?.getAttribute('data-phase')).toBe('night');
    // The elapsed stroke is one neutral colour by day and by night, set by the stylesheet.
    expect(daytime.querySelector('.figure .elapsed')).not.toBeNull();
    expect(nighttime.querySelector('.figure .elapsed')).not.toBeNull();
  });

  it('keeps the original sun and moon artwork: the daytime and nighttime markers are images', async () => {
    const daytime = await render(day);
    const nighttime = await render({ ...day, phase: 'night' });

    expect(daytime.querySelector('img.body')?.getAttribute('src')).toContain('clear-day');
    expect(nighttime.querySelector('img.body')?.getAttribute('src')).toContain('clear-night');
    expect(daytime.querySelector('svg.body')).toBeNull();
  });

  it.each([0, 0.25, 0.5, 0.75, 1])(
    'keeps the marker on the drawn arc at %s progress',
    async (progress) => {
      const element = await render({ ...day, progress });
      const icon = element.querySelector<HTMLImageElement>('img.body');
      const point = sunArcPoint(progress);

      expect(Number.parseFloat(icon?.style.left ?? '')).toBeCloseTo((point.x / 240) * 100);
      expect(Number.parseFloat(icon?.style.top ?? '')).toBeCloseTo((point.y / 72) * 100);
      const elapsed = element.querySelector('.elapsed');

      if (progress === 0) {
        expect(elapsed).toBeNull();
      } else {
        const end = elapsedEnd(element);

        expect(end?.x).toBeCloseTo(point.x, 1);
        expect(end?.y).toBeCloseTo(point.y, 1);
      }
    },
  );

  it('omits the marker and keeps the unknown endpoint as a dash when progress is unknown', async () => {
    const element = await render({
      ...day,
      phase: 'night',
      progress: null,
      endpoints: [
        { name: 'Sunset', time: null },
        { name: 'Sunrise', time: day.endpoints?.[0].time ?? null },
      ],
    });

    // Without a known progress no marker is drawn, so it never sits off the arc.
    expect(element.querySelector('img')).toBeNull();
    expect(element.querySelector('.remaining')).not.toBeNull();
    expect(element.querySelector('.elapsed')).toBeNull();
    expect(element.querySelector('.time')?.textContent?.trim()).toBe('–');
    expect(element.querySelector('.time')?.querySelector('time')).toBeNull();
  });

  it('describes polar periods instead of naming endpoints', async () => {
    const element = await render({
      phase: 'day',
      polar: true,
      progress: null,
      endpoints: null,
      duration: null,
      countdown: null,
      description: 'Polar day: the sun does not set today',
    });

    expect(element.querySelector('dl')).toBeNull();
    expect(element.querySelector('.polar')?.textContent).toBe(
      'Polar day: the sun does not set today',
    );
    expect(element.querySelector('.elapsed')?.getAttribute('d')).toBe(SUN_ARC_PATH);
  });
});
