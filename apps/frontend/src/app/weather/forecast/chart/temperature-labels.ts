export type LabelAnchor = { readonly x: number; readonly y: number } | null;

export type LabelSeries = 'maximum' | 'minimum';

export interface TemperatureLabel {
  readonly series: LabelSeries;
  readonly day: number;
  readonly text: string;
  readonly x: number;
  readonly top: number;
}

export interface TemperatureLabelInput {
  readonly maximum: readonly LabelAnchor[];
  readonly minimum: readonly LabelAnchor[];
  readonly maximumText: readonly (string | null)[];
  readonly minimumText: readonly (string | null)[];
  readonly columnWidth: number;
  readonly measure: (text: string) => number;
  readonly height: number;
  readonly area: { readonly top: number; readonly bottom: number };
}

export const LABEL_OFFSET = 10;
export const LABEL_GAP = 6;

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

// Within a day, a low that would still touch its high (only when the plot clamps them together) is
// left out, so labels never overlap.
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
