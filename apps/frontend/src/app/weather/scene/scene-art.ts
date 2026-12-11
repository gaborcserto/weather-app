/** Static artwork for the weather scene; the template renders it and the palette colours it. */

/** Silhouette names, in the order their definitions are rendered. */
export const CLOUD_SHAPES = ['wide', 'small', 'long', 'tall'] as const;

export type CloudShape = (typeof CLOUD_SHAPES)[number];

/** A circle as [cx, cy, r]. */
export type Lobe = readonly [cx: number, cy: number, r: number];

/**
 * A flat cloud: a row of overlapping lobes resting on a flat bottom. The first and last lobes touch
 * the bottom line, so the outline rounds smoothly into it at both ends.
 */
export interface CloudSilhouette {
  /** The flat bottom line, in silhouette units. */
  readonly bottom: number;
  /** Lobes from left to right; neighbours overlap, and every lobe shows on the top edge. */
  readonly lobes: readonly Lobe[];
  /** Coordinate box of the cloud's own SVG: it encloses the outline with a small margin. */
  readonly viewBox: readonly [width: number, height: number];
}

/** Which scenes show a cloud: `few` already in partly cloudy skies, `many` only in cloudy ones. */
export type CloudDensity = 'few' | 'many';

export interface SceneCloud {
  readonly shape: CloudShape;
  readonly density: CloudDensity;
  /** Left edge and width as percentages of the panel width; top as a percentage of its height. */
  readonly left: number;
  readonly top: number;
  readonly width: number;
  /** Mirrors the silhouette so repeated shapes do not look identical. */
  readonly flip: boolean;
}

export interface CloudLayer {
  /** Far clouds are small, pale and slow; near clouds are large and move the most. */
  readonly name: 'far' | 'mid' | 'near';
  readonly clouds: readonly SceneCloud[];
}

/** A placed cloud as rendered: its left edge includes the copy offset. */
export interface CloudSprite extends SceneCloud {
  readonly viewBox: string;
}

/**
 * Original asymmetric cumulus silhouettes in the rounded Meteocons family. Lobes differ in size
 * and spacing so no cloud is a row of equal circles.
 */
export const CLOUD_SILHOUETTES: Readonly<Record<CloudShape, CloudSilhouette>> = {
  wide: {
    bottom: 92,
    lobes: [
      [30, 70, 22],
      [70, 56, 30],
      [116, 46, 36],
      [158, 68, 24],
    ],
    viewBox: [190, 96],
  },
  small: {
    bottom: 64,
    lobes: [
      [22, 48, 16],
      [50, 36, 22],
      [80, 50, 14],
    ],
    viewBox: [100, 68],
  },
  long: {
    bottom: 60,
    lobes: [
      [24, 42, 18],
      [60, 34, 26],
      [104, 38, 22],
      [146, 32, 26],
      [186, 42, 18],
    ],
    viewBox: [210, 64],
  },
  tall: {
    bottom: 78,
    lobes: [
      [30, 58, 20],
      [66, 42, 30],
      [104, 50, 24],
      [128, 64, 14],
    ],
    viewBox: [148, 82],
  },
};

interface Point {
  readonly x: number;
  readonly y: number;
}

/** Where two overlapping lobes cross on the upper side, or null if they do not cross. */
export function upperCrossing([x1, y1, r1]: Lobe, [x2, y2, r2]: Lobe): Point | null {
  const distance = Math.hypot(x2 - x1, y2 - y1);

  if (distance === 0 || distance >= r1 + r2 || distance <= Math.abs(r1 - r2)) {
    return null;
  }

  const along = (r1 ** 2 - r2 ** 2 + distance ** 2) / (2 * distance);
  const across = Math.sqrt(r1 ** 2 - along ** 2);
  const [ux, uy] = [(x2 - x1) / distance, (y2 - y1) / distance];
  const [mx, my] = [x1 + along * ux, y1 + along * uy];
  const crossings = [
    { x: mx - across * uy, y: my + across * ux },
    { x: mx + across * uy, y: my - across * ux },
  ];

  return crossings[0].y < crossings[1].y ? crossings[0] : crossings[1];
}

const round = (value: number): number => Math.round(value * 100) / 100;

/** A clockwise arc along a lobe to the given point, choosing the long way round when needed. */
function arcTo([cx, cy, r]: Lobe, from: Point, to: Point): string {
  const angle = ({ x, y }: Point): number => Math.atan2(y - cy, x - cx);
  const sweep = (angle(to) - angle(from) + 2 * Math.PI) % (2 * Math.PI);

  return `A${r} ${r} 0 ${sweep > Math.PI ? 1 : 0} 1 ${round(to.x)} ${round(to.y)}`;
}

/**
 * The cloud as one closed outline: up the first lobe from the bottom line, along the top edge of
 * each lobe to where it crosses the next, down the last lobe and straight back along the bottom.
 * One shape with one fill has no internal edges, so no seam can show where lobes meet.
 */
export function cloudOutline({ bottom, lobes }: CloudSilhouette): string {
  const first = lobes[0];
  const last = lobes.at(-1);

  if (!first || !last) {
    return '';
  }

  const start = { x: first[0], y: bottom };
  const end = { x: last[0], y: bottom };
  const crossings = lobes.slice(1).map((lobe, index) => upperCrossing(lobes[index] ?? lobe, lobe));
  const points = [start, ...crossings.filter((point): point is Point => point !== null), end];
  const arcs = lobes.map((lobe, index) =>
    arcTo(lobe, points[index] ?? start, points[index + 1] ?? end),
  );

  return `M${round(start.x)} ${round(start.y)}${arcs.join('')}Z`;
}

function cloud(
  shape: CloudShape,
  density: CloudDensity,
  [left, top, width]: readonly [number, number, number],
  flip = false,
): SceneCloud {
  return { shape, density, left, top, width, flip };
}

/**
 * Cloud placement per depth layer. Clouds drift across the whole width, so they keep to the band of
 * sky between the place and date lines (about 5–16% of the height) and the large temperature
 * (from about 36%): far clouds high in the band, near ones lower and larger, all smaller than the
 * reading. Clouds of one layer never share a column, so they cannot overlap whatever the panel's
 * aspect ratio. Each layer drifts by exactly one panel width and repeats, so a cloud may overhang
 * the right edge: its copy one width to the left completes it.
 */
export const CLOUD_LAYERS: readonly CloudLayer[] = [
  {
    name: 'far',
    clouds: [
      cloud('small', 'few', [6, 18, 10]),
      cloud('long', 'many', [30, 19, 20], true),
      cloud('small', 'many', [58, 17, 9], true),
      cloud('tall', 'few', [76, 18, 12]),
    ],
  },
  {
    name: 'mid',
    clouds: [
      cloud('wide', 'many', [-4, 20, 24]),
      cloud('tall', 'few', [40, 18, 16], true),
      cloud('long', 'many', [66, 22, 22]),
    ],
  },
  {
    name: 'near',
    clouds: [
      cloud('wide', 'few', [56, 20, 28], true),
      cloud('tall', 'many', [14, 22, 20]),
      cloud('small', 'many', [94, 25, 12], true),
    ],
  },
];

/** Copies of each cloud layer, in panel widths, that together form a seamless drift loop. */
export const CLOUD_COPIES = [-1, 0, 1] as const;

/** Every rendered cloud of a layer: each placement once per copy, with its own view box. */
export function cloudSprites(layer: CloudLayer): CloudSprite[] {
  return CLOUD_COPIES.flatMap((copy) =>
    layer.clouds.map((cloud) => {
      const [width, height] = CLOUD_SILHOUETTES[cloud.shape].viewBox;

      return { ...cloud, left: cloud.left + copy * 100, viewBox: `0 0 ${width} ${height}` };
    }),
  );
}

/**
 * Asymmetric ridges on a 300 × 170 box, from the hazy far ridge (1) to the nearest slope (4). Each
 * crest sits at a different place so the layers never read as a repeating wave.
 */
export const HILL_PATHS: readonly string[] = [
  'M0 70C30 58 52 52 78 60S118 50 150 44 206 58 236 62 280 54 300 50V170H0Z',
  'M0 96C26 84 60 80 92 92S146 84 178 76 246 90 300 84V170H0Z',
  'M0 118C40 104 70 112 102 122S170 108 212 104 272 116 300 112V170H0Z',
  'M0 140C34 132 64 136 96 146S168 140 204 132 274 140 300 136V170H0Z',
];

export const HILLS = [1, 2, 3, 4] as const;

/** Stars as [x, y, radius, twinkles] on a 300 × 60 band, kept to the top and right edges. */
export const STARS: readonly (readonly [number, number, number, boolean])[] = [
  [150, 6, 0.5, false],
  [172, 18, 0.35, true],
  [196, 9, 0.45, false],
  [214, 26, 0.3, false],
  [232, 5, 0.5, true],
  [248, 16, 0.35, false],
  [262, 30, 0.4, false],
  [276, 8, 0.55, true],
  [290, 20, 0.4, false],
  [284, 44, 0.35, false],
  [296, 34, 0.45, true],
  [120, 4, 0.35, false],
];
