import type { Messages } from '../../i18n/messages.en';
import { formatMessage, type Language } from '../../language.service';

export function formatPercent(value: number, language: Language): string {
  return new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 0 }).format(
    value / 100,
  );
}

export function formatDuration(milliseconds: number, text: Messages): string {
  const totalMinutes = Math.round(milliseconds / 60_000);

  return formatMessage(text.durationHoursMinutes, {
    hours: Math.floor(totalMinutes / 60),
    minutes: totalMinutes % 60,
  });
}
