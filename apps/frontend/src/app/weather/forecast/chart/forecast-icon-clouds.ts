/**
 * Cloud colours for the forecast chart's condition icons. Meteocons clouds are near-white, which
 * reads on the dark panel but fades into the light one, so the light theme supplies deeper
 * blue-grey tokens and the chart recolours only the cloud parts of each bundled SVG. Sun, moon,
 * precipitation and lightning colours, gradients and shapes stay as drawn.
 */
export interface CloudPalette {
  /** Main cloud gradient, top and bottom stops. */
  readonly top: string;
  readonly bottom: string;
  readonly outline: string;
  /** The darker cloud behind the main one in the overcast icon; its outline matches its bottom. */
  readonly backTop: string;
  readonly backBottom: string;
}

type CloudRole = keyof CloudPalette;

const PALETTE_TOKENS: Readonly<Record<CloudRole, string>> = {
  top: '--color-forecast-icon-cloud-top',
  bottom: '--color-forecast-icon-cloud-bottom',
  outline: '--color-forecast-icon-cloud-outline',
  backTop: '--color-forecast-icon-back-cloud-top',
  backBottom: '--color-forecast-icon-back-cloud-bottom',
};

/** The bundled Meteocons cloud colours, by attribute and lowercase value. */
const CLOUD_ROLES: Readonly<Record<string, CloudRole>> = {
  'stop-color #f3f7fe': 'top',
  'stop-color #e6effc': 'bottom',
  'stop-color #deeafb': 'bottom',
  'stroke #e6effc': 'outline',
  'stop-color #b0bccd': 'backTop',
  'stop-color #94a3b8': 'backBottom',
  'stroke #94a3b8': 'backBottom',
};

const COLOR_ATTRIBUTE = /\b(stop-color|stroke)="(#[\da-f]{6})"/gi;
const HEX_COLOR = /^#[\da-f]{6}$/i;

/**
 * Reads the palette from theme tokens. Null when any token is unset or not a six-digit hex colour,
 * as in the dark theme, so the icons keep their own colours.
 */
export function cloudPalette(token: (name: string) => string): CloudPalette | null {
  const color = (role: CloudRole): string | null => {
    const value = token(PALETTE_TOKENS[role]).trim();

    return HEX_COLOR.test(value) ? value : null;
  };
  const top = color('top');
  const bottom = color('bottom');
  const outline = color('outline');
  const backTop = color('backTop');
  const backBottom = color('backBottom');

  return top && bottom && outline && backTop && backBottom
    ? { top, bottom, outline, backTop, backBottom }
    : null;
}

/** Replaces the known cloud colours of a bundled Meteocons SVG; every other colour is kept. */
export function recolorClouds(svg: string, palette: CloudPalette): string {
  return svg.replace(COLOR_ATTRIBUTE, (match, attribute: string, color: string) => {
    const role = CLOUD_ROLES[`${attribute} ${color.toLowerCase()}`];

    return role ? `${attribute}="${palette[role]}"` : match;
  });
}

/** Stable cache key for a palette. */
export function paletteKey(palette: CloudPalette): string {
  return [palette.top, palette.bottom, palette.outline, palette.backTop, palette.backBottom].join();
}

export function svgDataUrl(svg: string): string {
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
