import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  viewChild,
} from '@angular/core';

import type { PrecipitationIntensity, WeatherCondition } from '@weather-news/contracts';

import {
  CLOUD_LAYERS,
  CLOUD_SILHOUETTES,
  CLOUD_SHAPES,
  cloudOutline,
  cloudSprites,
  HILL_PATHS,
  HILLS,
  STARS,
} from './scene-art';
import { SceneMotion } from './scene-motion';
import { paletteProperties, scenePalette } from './scene-palette';
import type { ParticleStyle } from './weather-particles';

/** Visual families; several conditions share one scene so the art stays small and consistent. */
export type WeatherScene = 'clear' | 'partly' | 'overcast' | 'fog' | 'rain' | 'snow' | 'storm';

const SCENES: Readonly<Record<WeatherCondition, WeatherScene>> = {
  clear: 'clear',
  'partly-cloudy': 'partly',
  overcast: 'overcast',
  unknown: 'overcast',
  fog: 'fog',
  drizzle: 'rain',
  'freezing-drizzle': 'rain',
  rain: 'rain',
  'freezing-rain': 'rain',
  'rain-showers': 'rain',
  snow: 'snow',
  'snow-showers': 'snow',
  thunderstorm: 'storm',
  'thunderstorm-hail': 'storm',
};

const PARTICLES: Readonly<Partial<Record<WeatherCondition, ParticleStyle>>> = {
  drizzle: 'drizzle',
  'freezing-drizzle': 'drizzle',
  rain: 'rain',
  'freezing-rain': 'rain',
  'rain-showers': 'rain',
  thunderstorm: 'rain',
  'thunderstorm-hail': 'rain',
  snow: 'snow',
  'snow-showers': 'snow',
};

/** Silhouettes rendered once as shared definitions, and every cloud each depth layer draws. */
const SILHOUETTES = CLOUD_SHAPES.map((shape) => ({
  shape,
  outline: cloudOutline(CLOUD_SILHOUETTES[shape]),
}));
const CLOUD_SPRITE_LAYERS = CLOUD_LAYERS.map((layer) => ({
  name: layer.name,
  sprites: cloudSprites(layer),
}));

export function weatherScene(condition: WeatherCondition): WeatherScene {
  return SCENES[condition];
}

/** The falling particles a condition shows, or null for dry conditions. */
export function particleStyle(condition: WeatherCondition): ParticleStyle | null {
  return PARTICLES[condition] ?? null;
}

/**
 * Decorative, layered hero background. It is hidden from assistive technology and never intercepts
 * pointer input. Ambient drift, pointer parallax and particles are owned by {@link SceneMotion};
 * the scene is static when the user prefers reduced motion.
 */
@Component({
  selector: 'app-weather-scene',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './weather-scene.html',
  styleUrl: './weather-scene.scss',
  host: {
    'aria-hidden': 'true',
    '[class]': "'scene-' + (scene() ?? 'empty')",
    '[class.night]': 'night()',
    '[class.twilight]': 'twilight()',
    '[class.active]': 'active()',
    '[class.heavy]': "intensity() === 'heavy'",
    '[style]': 'palette()',
  },
})
export class WeatherSceneLayers {
  /** Null shows the neutral softened landscape used before weather is available. */
  readonly scene = input<WeatherScene | null>(null);
  readonly particles = input<ParticleStyle | null>(null);
  readonly intensity = input<PrecipitationIntensity | null>(null);
  readonly night = input(false);
  readonly twilight = input(false);
  /** East–west particle drift from the observed wind, −1 to 1. */
  readonly windDrift = input(0);
  /** In focus with ambient motion once weather is shown; softened and still otherwise. */
  readonly active = input(false);

  readonly silhouettes = SILHOUETTES;
  readonly cloudLayers = CLOUD_SPRITE_LAYERS;
  readonly hills = HILLS;
  readonly hillPaths = HILL_PATHS;
  readonly stars = STARS;
  /** Scene colours as custom properties; the stylesheet only arranges the layers. */
  readonly palette = computed(() =>
    paletteProperties(
      scenePalette(this.scene(), { night: this.night(), heavy: this.intensity() === 'heavy' }),
    ),
  );

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('particles');
  private motion: SceneMotion | null = null;

  constructor() {
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      this.motion = SceneMotion.attach(this.host, this.canvas().nativeElement);
      this.configure();
    });

    effect(() => this.configure());
    destroyRef.onDestroy(() => this.motion?.destroy());
  }

  private configure(): void {
    const particles = this.active() ? this.particles() : null;

    this.motion?.configure({
      active: this.active(),
      particles,
      intensity: this.intensity(),
      drift: this.windDrift(),
    });
  }
}
