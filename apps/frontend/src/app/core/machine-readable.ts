export interface NumberReading {
  readonly text: string;
  /** ASCII decimal number rounded as displayed, such as "-3" or "0.4". */
  readonly value: string;
}

export interface TimeReading {
  readonly text: string;
  readonly datetime: string;
}

/**
 * The machine-readable form of a displayed number: rounded to the same fraction digits as the
 * localized text, without grouping or locale-specific digits and signs, and never "-0".
 */
export function machineNumber(value: number, maximumFractionDigits = 0): string {
  const text = new Intl.NumberFormat('en-US', {
    maximumFractionDigits,
    useGrouping: false,
  }).format(value);

  return text === '-0' ? '0' : text;
}
