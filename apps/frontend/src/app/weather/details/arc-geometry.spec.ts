import { describe, expect, it } from 'vitest';

import { SUN_ARC_BOX, SUN_ARC_PATH, sunArcElapsedPath, sunArcPoint } from './arc-geometry';

const SHARES = [0, 0.25, 0.5, 0.75, 1] as const;

describe('sun arc geometry', () => {
  it.each(SHARES)('places progress %s on the rendered ellipse inside the box', (share) => {
    const point = sunArcPoint(share);
    const normalized = ((point.x - 120) / 110) ** 2 + ((point.y - 62) / 52) ** 2;

    expect(normalized).toBeCloseTo(1, 10);
    expect(point.x).toBeGreaterThanOrEqual(0);
    expect(point.x).toBeLessThanOrEqual(SUN_ARC_BOX.width);
    expect(point.y).toBeGreaterThanOrEqual(0);
    expect(point.y).toBeLessThanOrEqual(SUN_ARC_BOX.height);
  });

  it('starts and ends on the horizon and peaks at the top of the arc', () => {
    expect(SUN_ARC_PATH).toBe('M10 62A110 52 0 0 1 230 62');
    expect(sunArcPoint(0)).toEqual({ x: 10, y: 62 });
    expect(sunArcPoint(1).y).toBeCloseTo(62, 10);
    expect(sunArcPoint(0.5).y).toBeCloseTo(10, 10);
  });

  it('keeps the marker advancing from sunrise toward sunset', () => {
    const xs = SHARES.map((share) => sunArcPoint(share).x);

    expect(xs).toEqual([...xs].sort((a, b) => a - b));
  });

  it('draws the elapsed arc from sunrise to exactly the marker position', () => {
    expect(sunArcElapsedPath(1)).toBe(SUN_ARC_PATH);

    for (const share of [0.1, 0.25, 0.5, 0.75, 0.9]) {
      const end = sunArcPoint(share);

      const round = (value: number): number => Math.round(value * 100) / 100;

      expect(sunArcElapsedPath(share)).toBe(`M10 62A110 52 0 0 1 ${round(end.x)} ${round(end.y)}`);
    }
  });
});
