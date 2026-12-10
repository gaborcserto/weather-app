import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ThemeService } from '../../theme.service';
import { particleStyle, WeatherSceneLayers, weatherScene } from './weather-scene';

describe('weatherScene', () => {
  it.each([
    ['clear', 'clear'],
    ['partly-cloudy', 'partly'],
    ['unknown', 'overcast'],
    ['freezing-drizzle', 'rain'],
    ['rain-showers', 'rain'],
    ['snow-showers', 'snow'],
    ['thunderstorm-hail', 'storm'],
    ['fog', 'fog'],
  ] as const)('maps %s to the %s scene', (condition, scene) => {
    expect(weatherScene(condition)).toBe(scene);
  });
});

describe('particleStyle', () => {
  it.each([
    ['clear', null],
    ['fog', null],
    ['drizzle', 'drizzle'],
    ['freezing-drizzle', 'drizzle'],
    ['rain-showers', 'rain'],
    ['thunderstorm', 'rain'],
    ['snow-showers', 'snow'],
  ] as const)('gives %s the %s particles', (condition, style) => {
    expect(particleStyle(condition)).toBe(style);
  });
});

describe('WeatherSceneLayers', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('is decorative and reflects scene, time of day and focus', async () => {
    const fixture = TestBed.createComponent(WeatherSceneLayers);
    const host = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();

    expect(host.getAttribute('aria-hidden')).toBe('true');
    expect(host.className).toBe('scene-empty');

    fixture.componentRef.setInput('scene', 'rain');
    fixture.componentRef.setInput('night', true);
    fixture.componentRef.setInput('active', true);
    await fixture.whenStable();

    expect(host.classList).toContain('scene-rain');
    expect(host.classList).toContain('night');
    expect(host.classList).toContain('active');
  });

  it('follows day and night of the location, never the app theme', async () => {
    const theme = TestBed.inject(ThemeService);
    const fixture = TestBed.createComponent(WeatherSceneLayers);
    const host = fixture.nativeElement as HTMLElement;
    const snapshot = () => ({ classes: host.className, style: host.getAttribute('style') });
    fixture.componentRef.setInput('scene', 'partly');

    for (const night of [false, true]) {
      fixture.componentRef.setInput('night', night);
      theme.setPreference('light');
      await fixture.whenStable();
      const light = snapshot();
      theme.setPreference('dark');
      await fixture.whenStable();

      expect(snapshot()).toEqual(light);
      expect(host.classList.contains('night')).toBe(night);
    }

    theme.setPreference('system');
    delete document.documentElement.dataset['theme'];
  });

  it('keeps every decorative layer inside one frame so blur and scale apply to all of them', async () => {
    const fixture = TestBed.createComponent(WeatherSceneLayers);
    fixture.componentRef.setInput('scene', 'storm');
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const frame = host.querySelector('.frame');
    const layers = host.querySelectorAll('.layer');

    expect(frame).not.toBeNull();
    expect(layers.length).toBeGreaterThan(4);
    for (const layer of layers) {
      expect(frame?.contains(layer)).toBe(true);
    }
    expect(frame?.querySelector('canvas')).not.toBeNull();
  });

  it('marks heavy precipitation and twilight for styling', async () => {
    const fixture = TestBed.createComponent(WeatherSceneLayers);
    fixture.componentRef.setInput('scene', 'rain');
    fixture.componentRef.setInput('intensity', 'heavy');
    fixture.componentRef.setInput('twilight', true);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;

    expect(host.classList).toContain('heavy');
    expect(host.classList).toContain('twilight');
  });
});
