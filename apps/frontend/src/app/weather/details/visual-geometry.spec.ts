import { describe, expect, it } from 'vitest';

import { CLOUD_SILHOUETTES } from '../scene/scene-art';
import { cloudBox, cloudFillRect, cloudViewBox, CLOUD_OUTLINE_MARGIN } from './visual-geometry';

const box = cloudBox(CLOUD_SILHOUETTES.small);

describe('cloud geometry', () => {
  it('measures the outline from its lobes and base, not from the drawing frame', () => {
    expect(box).toEqual({ left: 6, top: 14, right: 94, bottom: 64 });
  });

  it('frames the outline and its stroke in the viewBox', () => {
    expect(cloudViewBox(box)).toBe('5 13 90 52');
    expect(CLOUD_OUTLINE_MARGIN).toBe(1);
  });

  it('leaves the cloud empty at 0 and covers it entirely at 1', () => {
    const empty = cloudFillRect(box, 0);
    const full = cloudFillRect(box, 1);

    // The fill's top edge sits on the base at 0, so no part of the cloud lies inside it.
    expect(empty.y).toBe(box.bottom);
    // At 1 the fill's top edge reaches the top of the cloud's outline.
    expect(full.y).toBe(box.top);
    expect(full.y + full.height).toBe(box.bottom + CLOUD_OUTLINE_MARGIN);
  });

  it('spans the cloud horizontally, past its outline stroke', () => {
    const rect = cloudFillRect(box, 0.5);

    expect(rect.x).toBe(box.left - CLOUD_OUTLINE_MARGIN);
    expect(rect.width).toBe(box.right - box.left + 2 * CLOUD_OUTLINE_MARGIN);
  });

  it.each([0, 0.25, 0.5, 0.62, 0.75, 1])(
    'places the fill edge proportionally at %d of the cloud height',
    (fraction) => {
      const rect = cloudFillRect(box, fraction);
      const level = (box.bottom - rect.y) / (box.bottom - box.top);

      expect(level).toBeCloseTo(fraction, 12);
    },
  );

  it('progresses continuously and monotonically across the full range', () => {
    const edges = Array.from({ length: 101 }, (_, step) => cloudFillRect(box, step / 100).y);

    for (let index = 1; index < edges.length; index += 1) {
      expect(edges[index]).toBeLessThan(edges[index - 1] ?? Number.POSITIVE_INFINITY);
    }
  });

  it('clamps readings outside the range to an empty or full cloud', () => {
    expect(cloudFillRect(box, -0.5)).toEqual(cloudFillRect(box, 0));
    expect(cloudFillRect(box, 1.5)).toEqual(cloudFillRect(box, 1));
  });
});
