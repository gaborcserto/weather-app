import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import type { WeatherCondition, WeatherConditionInfo } from '@weather-news/contracts';

import { FavoriteAtmosphere, favoriteAtmosphere } from './favorite-atmosphere';

function info(
  condition: WeatherCondition,
  isDay: boolean | null = true,
  intensity: WeatherConditionInfo['intensity'] = null,
): WeatherConditionInfo {
  return { condition, isDay, intensity };
}

const CONDITIONS: readonly WeatherCondition[] = [
  'clear',
  'partly-cloudy',
  'overcast',
  'fog',
  'drizzle',
  'freezing-drizzle',
  'rain',
  'freezing-rain',
  'rain-showers',
  'snow',
  'snow-showers',
  'thunderstorm',
  'thunderstorm-hail',
  'unknown',
];

/*
 * Theme values the stylesheet mixes: `--atmosphere-tint` with `--color-surface-muted`, and the
 * card text (`--color-text`, and the 55 % mix of it with `--color-text-secondary`). Keep in step
 * with styles/_tokens.scss and styles/_themes.scss.
 */
const THEMES = {
  light: { tint: 0.22, surface: '#f1f5fa', text: '#172033', secondary: '#526078' },
  dark: { tint: 0.4, surface: '#1f2b3f', text: '#f8fafc', secondary: '#cbd5e1' },
} as const;

type Rgb = readonly [number, number, number];

function rgb(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16);

  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

/** CSS `color-mix(in srgb, a share, b)`. */
function mix(a: Rgb, b: Rgb, share: number): Rgb {
  const channel = (index: 0 | 1 | 2): number => a[index] * share + b[index] * (1 - share);

  return [channel(0), channel(1), channel(2)];
}

function luminance(colour: Rgb): number {
  const linear = (channel: number): number => {
    const ratio = channel / 255;

    return ratio <= 0.04045 ? ratio / 12.92 : ((ratio + 0.055) / 1.055) ** 2.4;
  };

  return 0.2126 * linear(colour[0]) + 0.7152 * linear(colour[1]) + 0.0722 * linear(colour[2]);
}

function contrast(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);

  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05);
}

describe('favoriteAtmosphere', () => {
  it('maps conditions to the main scene families and follows the observed night', () => {
    expect(favoriteAtmosphere(info('clear')).scene).toBe('clear');
    expect(favoriteAtmosphere(info('partly-cloudy')).scene).toBe('partly');
    expect(favoriteAtmosphere(info('drizzle')).scene).toBe('rain');
    expect(favoriteAtmosphere(info('thunderstorm-hail')).scene).toBe('storm');
    expect(favoriteAtmosphere(info('snow-showers')).scene).toBe('snow');
    expect(favoriteAtmosphere(info('fog')).scene).toBe('fog');
    expect(favoriteAtmosphere(info('clear', false)).night).toBe(true);
    // An unknown day state is shown as day, as the condition icon does.
    expect(favoriteAtmosphere(info('clear', null)).night).toBe(false);
  });

  it('reuses the scene palette sky and cloud colours', () => {
    expect(favoriteAtmosphere(info('clear')).colours).toEqual({
      '--atmosphere-top': '#4189d0',
      '--atmosphere-bottom': '#5a96d4',
      '--atmosphere-cloud': '#ffffff',
    });
    expect(favoriteAtmosphere(info('clear', false)).colours['--atmosphere-top']).toBe('#132d55');
  });

  it('keeps card text at 4.5:1 on every tint in both themes', () => {
    const variants = CONDITIONS.flatMap((condition) =>
      [true, false].flatMap((isDay) =>
        (['light', 'heavy'] as const).map((intensity) => info(condition, isDay, intensity)),
      ),
    );

    for (const theme of Object.values(THEMES)) {
      const surface = rgb(theme.surface);
      const text = rgb(theme.text);
      const secondary = mix(text, rgb(theme.secondary), 0.55);

      for (const variant of variants) {
        const { colours } = favoriteAtmosphere(variant);

        for (const stop of [colours['--atmosphere-top'], colours['--atmosphere-bottom']]) {
          const background = mix(rgb(stop ?? '#000000'), surface, theme.tint);

          expect(contrast(background, text)).toBeGreaterThanOrEqual(7);
          expect(contrast(background, secondary)).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });
});

describe('FavoriteAtmosphere', () => {
  async function render(view: ReturnType<typeof favoriteAtmosphere> | null): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(FavoriteAtmosphere);
    fixture.componentRef.setInput('atmosphere', view);
    await fixture.whenStable();

    return fixture.nativeElement as HTMLElement;
  }

  it('draws only restrained static details: stars on clear nights and a scene cloud', async () => {
    const night = await render(favoriteAtmosphere(info('clear', false)));

    expect(night.getAttribute('aria-hidden')).toBe('true');
    expect(night.querySelector('.stars')).not.toBeNull();
    expect(night.querySelectorAll('.cloud')).toHaveLength(0);

    const rain = await render(favoriteAtmosphere(info('rain')));

    expect(rain.className).toBe('atmosphere-rain');
    expect(rain.querySelector('.stars')).toBeNull();
    expect(rain.querySelectorAll('.cloud')).toHaveLength(1);
    expect(rain.style.getPropertyValue('--atmosphere-top')).toBe('#5a738d');
  });

  it('shows the neutral surface without weather', async () => {
    const neutral = await render(null);

    expect(neutral.className).toBe('atmosphere-neutral');
    expect(neutral.children).toHaveLength(0);
  });
});
