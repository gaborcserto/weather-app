/**
 * Upper half-ellipse for the sun path, in a 240 × 72 box. The horizon lies on the box's lower
 * edge, so the arc uses the card's width without growing as tall as a semicircle would.
 */
export const SUN_ARC_BOX = { width: 240, height: 72 } as const;
const SUN_ARC_CENTER = { x: 120, y: 62 };
const SUN_ARC_RADIUS = { x: 110, y: 52 } as const;
export const SUN_ARC_PATH = 'M10 62A110 52 0 0 1 230 62';

export function sunArcPoint(share: number): { readonly x: number; readonly y: number } {
  const angle = Math.PI * Math.min(1, Math.max(0, share));

  return {
    x: SUN_ARC_CENTER.x - SUN_ARC_RADIUS.x * Math.cos(angle),
    y: SUN_ARC_CENTER.y - SUN_ARC_RADIUS.y * Math.sin(angle),
  };
}

/**
 * The elapsed part of the arc, from sunrise to the marker. It ends exactly where `sunArcPoint`
 * places the marker. A dash along the path would instead follow arc length, which differs from the
 * marker's parametric angle away from the midday point, so the elapsed stroke would miss the marker.
 */
export function sunArcElapsedPath(share: number): string {
  const end = sunArcPoint(share);
  const round = (value: number): number => Math.round(value * 100) / 100;

  return `M10 62A110 52 0 0 1 ${round(end.x)} ${round(end.y)}`;
}
