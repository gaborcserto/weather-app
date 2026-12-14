import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import type { WeatherConditionInfo } from '@weather-news/contracts';

import { CLOUD_SILHOUETTES, cloudOutline, CloudShape, STARS } from '../weather/scene/scene-art';
import { scenePalette } from '../weather/scene/scene-palette';
import { WeatherScene, weatherScene } from '../weather/scene/weather-scene';

export interface FavoriteAtmosphereView {
  readonly scene: WeatherScene;
  readonly night: boolean;
  readonly colours: Readonly<Record<string, string>>;
}

// Night follows the observation, never the application theme.
export function favoriteAtmosphere(info: WeatherConditionInfo): FavoriteAtmosphereView {
  const scene = weatherScene(info.condition);
  const night = info.isDay === false;
  const palette = scenePalette(scene, { night, heavy: info.intensity === 'heavy' });

  return {
    scene,
    night,
    colours: {
      '--atmosphere-top': palette.sky[1],
      '--atmosphere-bottom': palette.sky[2],
      '--atmosphere-cloud': palette.cloud[0],
    },
  };
}

type CardCloud = Extract<CloudShape, 'wide' | 'small'>;

function outline(shape: CardCloud): { readonly path: string; readonly viewBox: string } {
  const silhouette = CLOUD_SILHOUETTES[shape];

  return { path: cloudOutline(silhouette), viewBox: `0 0 ${silhouette.viewBox.join(' ')}` };
}

const OUTLINES: Readonly<Record<CardCloud, ReturnType<typeof outline>>> = {
  wide: outline('wide'),
  small: outline('small'),
};

const SCENE_CLOUDS: Readonly<Record<WeatherScene, readonly CardCloud[]>> = {
  clear: [],
  partly: ['small'],
  overcast: ['wide'],
  fog: [],
  rain: ['wide'],
  snow: ['wide'],
  storm: ['wide'],
};

@Component({
  selector: 'app-favorite-atmosphere',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './favorite-atmosphere.html',
  styleUrl: './favorite-atmosphere.scss',
  host: {
    'aria-hidden': 'true',
    '[class]': "'atmosphere-' + (atmosphere()?.scene ?? 'neutral')",
    '[class.night]': 'atmosphere()?.night === true',
    '[style]': 'atmosphere()?.colours ?? null',
  },
})
export class FavoriteAtmosphere {
  readonly atmosphere = input<FavoriteAtmosphereView | null>(null);

  readonly stars = STARS;
  readonly clouds = computed(() => {
    const scene = this.atmosphere()?.scene;

    return scene ? SCENE_CLOUDS[scene].map((shape) => ({ shape, ...OUTLINES[shape] })) : [];
  });
  readonly starry = computed(() => {
    const view = this.atmosphere();

    return view?.night === true && (view.scene === 'clear' || view.scene === 'partly');
  });
}
