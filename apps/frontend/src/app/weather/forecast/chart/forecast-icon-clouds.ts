// Meteocons clouds are near-white and fade into the light panel, so the light theme recolours only
// the cloud parts of each bundled SVG.
export interface CloudPalette {
  readonly top: string;
  readonly bottom: string;
  readonly outline: string;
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

// Null when any token is not a six-digit hex colour, as in the dark theme, so the icons keep their
// own colours.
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

export function recolorClouds(svg: string, palette: CloudPalette): string {
  return svg.replace(COLOR_ATTRIBUTE, (match, attribute: string, color: string) => {
    const role = CLOUD_ROLES[`${attribute} ${color.toLowerCase()}`];

    return role ? `${attribute}="${palette[role]}"` : match;
  });
}

export function paletteKey(palette: CloudPalette): string {
  return [palette.top, palette.bottom, palette.outline, palette.backTop, palette.backBottom].join();
}

export function svgDataUrl(svg: string): string {
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
