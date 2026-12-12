import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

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
  summary: '8h 30m daylight',
  description: '50% of daylight passed',
};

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
    expect(Number.parseFloat(icon?.style.top ?? '')).toBeCloseTo((10 / 58) * 100);
    expect(element.querySelector('.elapsed')?.getAttribute('stroke-dasharray')).toBe('50 100');
    expect(element.querySelector('.remaining')).not.toBeNull();
    expect([...element.querySelectorAll('.time')].map((time) => time.textContent)).toEqual([
      '07:20',
      '15:50',
    ]);
    expect(
      [...element.querySelectorAll('.time time')].map((time) => time.getAttribute('datetime')),
    ).toEqual(['2026-12-07T06:20:00.000Z', '2026-12-07T14:50:00.000Z']);
  });

  it('shows the moon by night and keeps an unknown endpoint and progress unplaced', async () => {
    const element = await render({
      ...day,
      phase: 'night',
      progress: null,
      endpoints: [
        { name: 'Sunset', time: null },
        { name: 'Sunrise', time: day.endpoints?.[0].time ?? null },
      ],
    });

    expect(element.querySelector('img')?.getAttribute('src')).toContain('clear-night');
    expect(element.querySelector('.figure')?.classList).toContain('unplaced');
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
      summary: null,
      description: 'Polar day: the sun does not set today',
    });

    expect(element.querySelector('dl')).toBeNull();
    expect(element.querySelector('.polar')?.textContent).toBe(
      'Polar day: the sun does not set today',
    );
    expect(element.querySelector('.elapsed')?.getAttribute('stroke-dasharray')).toBe('100 100');
  });
});
