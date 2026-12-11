/** A day's point on the canvas, or null when its value is missing. */
export type LabelAnchor = { readonly x: number; readonly y: number } | null;

export type LabelSeries = 'maximum' | 'minimum';

/** One placed value label: centred on `x`, its text box spans `top` to `top + height`. */
export interface TemperatureLabel {
  readonly series: LabelSeries;
  readonly day: number;
  readonly text: string;
  readonly x: number;
  readonly top: number;
}

export interface TemperatureLabelInput {
  /** Daily high and low points in day order, with their formatted values. */
  readonly maximum: readonly LabelAnchor[];
  readonly minimum: readonly LabelAnchor[];
  readonly maximumText: readonly (string | null)[];
  readonly minimumText: readonly (string | null)[];
  /** Width of one day's column on the category axis. */
  readonly columnWidth: number;
  readonly measure: (text: string) => number;
  /** Height of one label's text box. */
  readonly height: number;
  /** Vertical bounds of the plot; labels never leave them. */
  readonly area: { readonly top: number; readonly bottom: number };
}

/** Space between a point and its label, and the least space between neighbouring labels. */
export const LABEL_OFFSET = 10;
export const LABEL_GAP = 6;

/**
 * Every how many days a label fits beside its neighbours without overlapping: 1 shows every day.
 * The widest label decides, so the visible days stay evenly spaced.
 */
export function labelStep(
  texts: readonly string[],
  columnWidth: number,
  measure: (text: string) => number,
): number {
  const widest = Math.max(0, ...texts.map(measure));

  return Math.max(1, Math.ceil((widest + LABEL_GAP) / columnWidth));
}

function overlaps(first: TemperatureLabel, second: TemperatureLabel, height: number): boolean {
  return first.top < second.top + height && second.top < first.top + height;
}

/**
 * Places each day's high above its point and its low below it, inside the plot. Labels are thinned
 * to an even step when the columns are too narrow for every day; within a day, a low that would
 * still touch its high (only possible when the plot clamps them together) is left out, so labels
 * never overlap. Missing values have no label; the tooltip and table keep every value.
 */
export function temperatureLabels(input: TemperatureLabelInput): TemperatureLabel[] {
  const { area, height } = input;

  if (!(input.columnWidth > 0)) {
    return [];
  }

  const texts = [...input.maximumText, ...input.minimumText].filter(
    (text): text is string => text !== null,
  );
  const step = labelStep(texts, input.columnWidth, input.measure);
  const clamp = (top: number): number => Math.min(Math.max(top, area.top), area.bottom - height);

  return input.maximum.flatMap((_, day) => {
    if (day % step !== 0) {
      return [];
    }

    const high = place('maximum', day, input, (y) => clamp(y - LABEL_OFFSET - height));
    const low = place('minimum', day, input, (y) => clamp(y + LABEL_OFFSET));

    return [
      ...(high ? [high] : []),
      ...(low && !(high && overlaps(high, low, height)) ? [low] : []),
    ];
  });
}

function place(
  series: LabelSeries,
  day: number,
  input: TemperatureLabelInput,
  top: (y: number) => number,
): TemperatureLabel | null {
  const anchor = input[series][day];
  const text = input[`${series}Text`][day];

  return anchor && text ? { series, day, text, x: anchor.x, top: top(anchor.y) } : null;
}
