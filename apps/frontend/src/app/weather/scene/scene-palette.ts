import type { WeatherScene } from './weather-scene';

type Gradient = readonly [top: string, bottom: string];

/**
 * Colours of one scene. They are applied as CSS custom properties, so the stylesheet only arranges
 * layers and the palettes stay a typed table whose contrast with the white foreground is checked.
 */
export interface ScenePalette {
  /**
   * Zenith, middle and horizon of the sky gradient. The zenith carries the small top-line label
   * (4.5:1 against white) and the middle and horizon the large reading (3:1), so the sky itself
   * provides the contrast instead of a dark overlay.
   */
  readonly sky: readonly [top: string, middle: string, bottom: string];
  /** Diffuse light from the upper right that suggests the time of day; never a sun or moon disc. */
  readonly light: string;
  /** Flat fill of near and middle clouds, and the deeper tone of the distant layer. */
  readonly cloud: readonly [body: string, shade: string];
  /** Hill gradients from the most distant ridge to the nearest slope. */
  readonly hills: readonly [Gradient, Gradient, Gradient, Gradient];
  readonly fog: string;
}

export interface PaletteOptions {
  readonly night: boolean;
  readonly heavy: boolean;
}

const MEADOW: ScenePalette['hills'] = [
  ['#5a949a', '#64999c'],
  ['#4a9653', '#3f894a'],
  ['#2f7a3b', '#2a6f35'],
  ['#286c32', '#22602b'],
];
const NIGHT_MEADOW: ScenePalette['hills'] = [
  ['#24405a', '#284459'],
  ['#1b4143', '#183a3b'],
  ['#1f4a3c', '#1b4235'],
  ['#235640', '#1e4b38'],
];
const GREY_MEADOW: ScenePalette['hills'] = [
  ['#6e8b93', '#7a959c'],
  ['#5a8a63', '#4f7d58'],
  ['#41714a', '#396641'],
  ['#36623e', '#2f5636'],
];

// A clear, saturated midday blue: deep at the zenith, lighter towards the horizon.
const DAY: ScenePalette = {
  sky: ['#296cba', '#4189d0', '#5a96d4'],
  light: 'rgb(255 238 200 / 30%)',
  cloud: ['#ffffff', '#dbe7f3'],
  hills: MEADOW,
  fog: '#e6edf3',
};

const OVERCAST: ScenePalette = {
  ...DAY,
  sky: ['#526d8a', '#6b87a3', '#7a94ad'],
  light: 'rgb(255 255 255 / 12%)',
  cloud: ['#c9d4df', '#adbccb'],
  hills: GREY_MEADOW,
};

const FOG: ScenePalette = {
  ...OVERCAST,
  sky: ['#53687c', '#667b8f', '#8192a5'],
  cloud: ['#bcc8d3', '#a1b0be'],
  fog: '#c4ced8',
};

const RAIN: ScenePalette = {
  ...OVERCAST,
  sky: ['#48627b', '#5a738d', '#7b92a8'],
  light: 'rgb(255 255 255 / 8%)',
  cloud: ['#aebcca', '#90a0b1'],
};

const SNOW: ScenePalette = {
  ...OVERCAST,
  sky: ['#506d8e', '#6c8cab', '#7a95b1'],
  light: 'rgb(255 255 255 / 14%)',
  cloud: ['#dfe7ef', '#c6d2de'],
  // Snow in flat afternoon light: cool slate slopes keep the calendar text legible.
  hills: [
    ['#8aa2b8', '#94abbf'],
    ['#7590a8', '#6c879f'],
    ['#566f88', '#4e677f'],
    ['#48607a', '#415870'],
  ],
  fog: '#e8eef4',
};

const STORM: ScenePalette = {
  ...RAIN,
  sky: ['#232d3a', '#344252', '#526172'],
  light: 'rgb(255 255 255 / 4%)',
  cloud: ['#677486', '#525e6e'],
  hills: [
    ['#45585d', '#4c5f63'],
    ['#2d4740', '#283f39'],
    ['#2f4c3d', '#2a4436'],
    ['#2c4a37', '#264131'],
  ],
};

const NIGHT: ScenePalette = {
  sky: ['#081833', '#132d55', '#29507d'],
  light: 'rgb(170 196 235 / 12%)',
  // Muted moonlit clouds: lighter than the sky, but never bright enough to glare.
  cloud: ['#5d7090', '#4a5c7a'],
  hills: NIGHT_MEADOW,
  fog: '#5d6f82',
};

const NIGHT_GREY: ScenePalette = {
  ...NIGHT,
  sky: ['#111a27', '#1d2b3d', '#33475c'],
  cloud: ['#56657a', '#454f62'],
};

const NIGHT_SNOW: ScenePalette = {
  ...NIGHT_GREY,
  cloud: ['#6d7d93', '#59687e'],
  hills: [
    ['#4a5e72', '#52667a'],
    ['#46596d', '#405265'],
    ['#4f6378', '#475a6f'],
    ['#566a7f', '#4e6176'],
  ],
};

const DAY_PALETTES: Readonly<Record<WeatherScene | 'empty', ScenePalette>> = {
  empty: DAY,
  clear: DAY,
  partly: DAY,
  overcast: OVERCAST,
  fog: FOG,
  rain: RAIN,
  snow: SNOW,
  storm: STORM,
};

/**
 * The palette for a scene. Night comes from the observed condition at the location, never from
 * the application theme, so both themes show the same sky.
 */
export function scenePalette(scene: WeatherScene | null, options: PaletteOptions): ScenePalette {
  if (options.night) {
    if (scene === 'snow') {
      return NIGHT_SNOW;
    }

    return scene === 'clear' || scene === 'partly' || scene === null ? NIGHT : NIGHT_GREY;
  }

  const palette = DAY_PALETTES[scene ?? 'empty'];

  return scene === 'rain' && options.heavy
    ? { ...palette, sky: ['#3e5669', '#4d6579', '#6a8196'] }
    : palette;
}

/**
 * Highest background luminance for white type: 3:1 for large text and 4.5:1 for small text, with a
 * margin for the hero's secondary lines, which are drawn at 92 % opacity.
 */
const LARGE_TEXT_CEILING = 0.26;
const SMALL_TEXT_CEILING = 0.155;

function channels(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16);

  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function luminance([red, green, blue]: readonly number[]): number {
  const linear = (channel = 0): number => {
    const ratio = channel / 255;

    return ratio <= 0.04045 ? ratio / 12.92 : ((ratio + 0.055) / 1.055) ** 2.4;
  };

  return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
}

/**
 * The lightest tint of a sky colour whose luminance stays at or below `limit`. The scrim darkens
 * the scene to this tone behind text (a `darken` blend keeps whichever is darker per channel), so
 * open sky up to that tone passes unchanged and only brighter clouds, snow and glow are toned down.
 */
export function contrastCeiling(base: string, limit: number): string {
  const colour = channels(base);
  const target = luminance(colour) > limit ? 0 : 255;
  let low = 0;
  let high = 1;

  for (let step = 0; step < 16; step += 1) {
    const amount = (low + high) / 2;
    const mixed = colour.map((channel) => channel + (target - channel) * amount);
    const fits = luminance(mixed) <= limit;

    if (fits === (target === 255)) {
      low = amount;
    } else {
      high = amount;
    }
  }

  const amount = target === 255 ? low : high;
  const hex = colour
    .map((channel) => Math.round(channel + (target - channel) * amount))
    .map((channel) => channel.toString(16).padStart(2, '0'));

  return `#${hex.join('')}`;
}

/** The palette as the custom properties the scene stylesheet reads. */
export function paletteProperties(palette: ScenePalette): Record<string, string> {
  const [skyTop, skyMiddle, skyBottom] = palette.sky;
  const hills = palette.hills.flatMap(([top, bottom], index) => [
    [`--h${index + 1}-top`, top],
    [`--h${index + 1}-bottom`, bottom],
  ]);

  return Object.fromEntries([
    ['--sky-top', skyTop],
    ['--sky-middle', skyMiddle],
    ['--sky-bottom', skyBottom],
    ['--light', palette.light],
    ['--cloud-body', palette.cloud[0]],
    ['--cloud-shade', palette.cloud[1]],
    ['--fog', palette.fog],
    ['--ceiling', contrastCeiling(skyMiddle, LARGE_TEXT_CEILING)],
    ['--ceiling-label', contrastCeiling(skyTop, SMALL_TEXT_CEILING)],
    ['--ceiling-ground', contrastCeiling(palette.hills[2][0], SMALL_TEXT_CEILING)],
    ...hills,
  ]);
}
