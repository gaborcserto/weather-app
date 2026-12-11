import { describe, expect, it } from 'vitest';

import { CloudPalette, cloudPalette, recolorClouds, svgDataUrl } from './forecast-icon-clouds';

const palette: CloudPalette = {
  top: '#111111',
  bottom: '#222222',
  outline: '#333333',
  backTop: '#444444',
  backBottom: '#555555',
};

const tokens: Readonly<Record<string, string>> = {
  '--color-forecast-icon-cloud-top': ' #111111',
  '--color-forecast-icon-cloud-bottom': '#222222',
  '--color-forecast-icon-cloud-outline': '#333333',
  '--color-forecast-icon-back-cloud-top': '#444444',
  '--color-forecast-icon-back-cloud-bottom': '#555555 ',
};

/** The colour attributes of the bundled overcast icon: a back cloud behind the main cloud. */
const OVERCAST = [
  '<path d="M83 48Z" fill="url(#a)" stroke="#94A3B8" stroke-miterlimit="10"/>',
  '<path d="M55 48Z" fill="url(#b)" stroke="#E6EFFC" stroke-miterlimit="10"/>',
  '<linearGradient id="a"><stop stop-color="#B0BCCD"/><stop offset="1" stop-color="#94A3B8"/></linearGradient>',
  '<linearGradient id="b"><stop stop-color="#F3F7FE"/><stop offset="1" stop-color="#E6EFFC"/></linearGradient>',
].join('');

/** The partly cloudy icons: lowercase colours, a sun and a #deeafb cloud bottom. */
const PARTLY_CLOUDY = [
  '<circle fill="url(#b)" stroke="#f8af18"/>',
  '<path fill="url(#a)" stroke="#e6effc" stroke-width="6"/>',
  '<linearGradient id="a"><stop offset="0" stop-color="#f3f7fe"/><stop offset="1" stop-color="#deeafb"/></linearGradient>',
  '<linearGradient id="b"><stop offset="0" stop-color="#fbbf24"/><stop offset="1" stop-color="#f59e0b"/></linearGradient>',
].join('');

/** Precipitation and fog drawn below the cloud. */
const PRECIPITATION =
  '<path stroke="#2885C7"/><path fill="#86C3DB"/><path stroke="#E2E8F0"/><stop stop-color="#F7B23B"/>';

describe('cloudPalette', () => {
  it('reads every cloud colour from the theme tokens', () => {
    expect(cloudPalette((name) => tokens[name] ?? '')).toEqual(palette);
  });

  it('keeps the icon colours when any token is unset or not a hex colour', () => {
    expect(cloudPalette(() => '')).toBeNull();
    expect(
      cloudPalette((name) =>
        name === '--color-forecast-icon-cloud-outline' ? 'red' : (tokens[name] ?? ''),
      ),
    ).toBeNull();
  });
});

describe('recolorClouds', () => {
  it('replaces the main and back cloud colours by their role', () => {
    expect(recolorClouds(OVERCAST, palette)).toBe(
      [
        '<path d="M83 48Z" fill="url(#a)" stroke="#555555" stroke-miterlimit="10"/>',
        '<path d="M55 48Z" fill="url(#b)" stroke="#333333" stroke-miterlimit="10"/>',
        '<linearGradient id="a"><stop stop-color="#444444"/><stop offset="1" stop-color="#555555"/></linearGradient>',
        '<linearGradient id="b"><stop stop-color="#111111"/><stop offset="1" stop-color="#222222"/></linearGradient>',
      ].join(''),
    );
  });

  it('matches lowercase colours and keeps the sun', () => {
    expect(recolorClouds(PARTLY_CLOUDY, palette)).toBe(
      [
        '<circle fill="url(#b)" stroke="#f8af18"/>',
        '<path fill="url(#a)" stroke="#333333" stroke-width="6"/>',
        '<linearGradient id="a"><stop offset="0" stop-color="#111111"/><stop offset="1" stop-color="#222222"/></linearGradient>',
        '<linearGradient id="b"><stop offset="0" stop-color="#fbbf24"/><stop offset="1" stop-color="#f59e0b"/></linearGradient>',
      ].join(''),
    );
  });

  it('keeps precipitation, fog and lightning colours', () => {
    expect(recolorClouds(PRECIPITATION, palette)).toBe(PRECIPITATION);
  });
});

describe('svgDataUrl', () => {
  it('encodes the SVG for use as an image source', () => {
    expect(svgDataUrl('<svg fill="#fff"/>')).toBe(
      'data:image/svg+xml,%3Csvg%20fill%3D%22%23fff%22%2F%3E',
    );
  });
});
