/**
 * Shared upper-semicircle geometry for the gauges and the sun path, in a 100 × 58 box: radius 40,
 * centred at (50, 50), so a 9-unit stroke and a marker fit inside the box.
 */
const ARC_RADIUS = 40;
export const ARC_BOX = { width: 100, height: 58 } as const;
export const SEMICIRCLE_PATH = 'M10 50a40 40 0 0 1 80 0';

/**
 * Point on the left-to-right semicircle for a share of its length: 0 at the left end, 1 at the
 * right and highest at 0.5.
 */
export function arcPoint(share: number): { readonly x: number; readonly y: number } {
  const angle = Math.PI * Math.min(1, Math.max(0, share));

  return {
    x: 50 - ARC_RADIUS * Math.cos(angle),
    y: 50 - ARC_RADIUS * Math.sin(angle),
  };
}
