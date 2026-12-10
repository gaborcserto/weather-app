import { describe, expect, it } from 'vitest';

import {
  CLOUD_COPIES,
  CLOUD_LAYERS,
  CLOUD_SHAPES,
  CLOUD_SILHOUETTES,
  cloudOutline,
  cloudSprites,
  upperCrossing,
} from './scene-art';

describe('cloud silhouettes', () => {
  it.each(CLOUD_SHAPES)('draw the %s cloud as one closed outline of arcs', (shape) => {
    const outline = cloudOutline(CLOUD_SILHOUETTES[shape]);

    // One subpath: no separate rectangles, circles or shade copies whose edges could show.
    expect(outline.match(/M/g)).toHaveLength(1);
    expect(outline.endsWith('Z')).toBe(true);
    expect(outline.match(/A/g)).toHaveLength(CLOUD_SILHOUETTES[shape].lobes.length);
  });

  it.each(CLOUD_SHAPES)('rest the %s cloud end lobes on its flat bottom', (shape) => {
    const { bottom, lobes } = CLOUD_SILHOUETTES[shape];
    const [first, last] = [lobes[0], lobes.at(-1)];

    expect(first && first[1] + first[2]).toBe(bottom);
    expect(last && last[1] + last[2]).toBe(bottom);
  });

  it.each(CLOUD_SHAPES)('let every %s lobe cross its neighbour on the top edge', (shape) => {
    const { bottom, lobes } = CLOUD_SILHOUETTES[shape];

    lobes.slice(1).forEach((lobe, index) => {
      const crossing = upperCrossing(lobes[index] ?? lobe, lobe);

      expect(crossing).not.toBeNull();
      expect(crossing?.y ?? bottom).toBeLessThan(bottom);

      // No third lobe covers the crossing, so the outline follows the true top edge.
      for (const [cx, cy, r] of lobes) {
        expect(Math.hypot((crossing?.x ?? 0) - cx, (crossing?.y ?? 0) - cy)).toBeGreaterThan(
          r - 0.01,
        );
      }
    });
  });

  it.each(CLOUD_SHAPES)('fit the %s outline inside its own view box', (shape) => {
    const { bottom, lobes, viewBox } = CLOUD_SILHOUETTES[shape];
    const [width, height] = viewBox;

    expect(bottom).toBeLessThan(height);
    for (const [cx, cy, r] of lobes) {
      expect(cx - r).toBeGreaterThan(0);
      expect(cx + r).toBeLessThan(width);
      expect(cy - r).toBeGreaterThan(0);
    }
  });

  it('vary lobe sizes so no cloud is a row of equal circles', () => {
    for (const shape of CLOUD_SHAPES) {
      const radii = new Set(CLOUD_SILHOUETTES[shape].lobes.map(([, , r]) => r));

      expect(radii.size).toBeGreaterThan(1);
    }
  });

  it('finds the upper crossing of two overlapping circles', () => {
    const crossing = upperCrossing([0, 0, 5], [6, 0, 5]);

    expect(crossing?.x).toBeCloseTo(3);
    expect(crossing?.y).toBeCloseTo(-4);
    expect(upperCrossing([0, 0, 2], [10, 0, 2])).toBeNull();
  });
});

describe('cloud layers', () => {
  it('renders one copy of every placement per drift offset', () => {
    for (const layer of CLOUD_LAYERS) {
      const sprites = cloudSprites(layer);

      expect(sprites).toHaveLength(layer.clouds.length * CLOUD_COPIES.length);
      expect(sprites.map(({ left }) => left)).toEqual(
        CLOUD_COPIES.flatMap((copy) => layer.clouds.map(({ left }) => left + copy * 100)),
      );
    }
  });

  it('gives each sprite the view box of its silhouette', () => {
    const [sprite] = cloudSprites(CLOUD_LAYERS[0] ?? { name: 'far', clouds: [] });
    const [width, height] = CLOUD_SILHOUETTES[sprite?.shape ?? 'wide'].viewBox;

    expect(sprite?.viewBox).toBe(`0 0 ${width} ${height}`);
  });

  it('never lets two clouds of one layer share a column, copies included', () => {
    for (const layer of CLOUD_LAYERS) {
      const spans = cloudSprites(layer)
        .map(({ left, width }) => [left, left + width] as const)
        .sort(([a], [b]) => a - b);

      spans.slice(1).forEach(([start], index) => {
        expect(start).toBeGreaterThanOrEqual(spans[index]?.[1] ?? start);
      });
    }
  });

  it('shows some clouds in partly cloudy skies and more in cloudy ones', () => {
    const densities = CLOUD_LAYERS.flatMap(({ clouds }) => clouds.map(({ density }) => density));

    expect(densities).toContain('few');
    expect(densities).toContain('many');
  });
});
