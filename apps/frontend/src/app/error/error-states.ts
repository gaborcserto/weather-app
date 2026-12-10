import type { MessageKey } from '../i18n/messages.en';
import type { WeatherIcon } from '../weather/weather-icon';

export type ErrorKind = 'not-found' | 'server' | 'unavailable' | 'unexpected' | 'offline';

/** Small additions drawn over a Meteocons cloud; the icon itself is never modified. */
export type ErrorFace = 'concerned' | 'confused' | 'sleeping';

/** A Meteocons weather icon, optionally with a face, or a Lucide symbol for non-weather states. */
export type ErrorArt =
  | { readonly type: 'weather'; readonly icon: WeatherIcon; readonly face: ErrorFace | null }
  | { readonly type: 'symbol'; readonly symbol: 'lucideWifiOff' };

type Digit = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';

export interface ErrorState {
  /** An HTTP-style code whose middle zero the illustration replaces; null when no code applies. */
  readonly code: `${Digit}0${Digit}` | null;
  readonly art: ErrorArt;
  /** Short name for the document title. */
  readonly title: MessageKey;
  readonly heading: MessageKey;
  readonly text: MessageKey;
  readonly retry: boolean;
  readonly home: boolean;
}

export const ERROR_STATES: Readonly<Record<ErrorKind, ErrorState>> = {
  'not-found': {
    code: '404',
    art: { type: 'weather', icon: 'cloudy', face: 'concerned' },
    title: 'notFound',
    heading: 'notFoundHeading',
    text: 'notFoundText',
    retry: false,
    home: true,
  },
  server: {
    code: '500',
    art: { type: 'weather', icon: 'thunderstorms', face: null },
    title: 'serverError',
    heading: 'unexpected',
    text: 'serverText',
    retry: true,
    home: true,
  },
  unavailable: {
    code: '503',
    art: { type: 'weather', icon: 'cloudy', face: 'sleeping' },
    title: 'service',
    heading: 'serviceHeading',
    text: 'serviceText',
    retry: true,
    home: true,
  },
  // A frontend failure, such as code that cannot load while online; it has no HTTP status.
  unexpected: {
    code: null,
    art: { type: 'weather', icon: 'cloudy', face: 'confused' },
    title: 'applicationError',
    heading: 'unexpectedHeading',
    text: 'unexpectedText',
    retry: true,
    home: true,
  },
  // The dashboard needs the connection too, so retrying is the only meaningful action.
  offline: {
    code: null,
    art: { type: 'symbol', symbol: 'lucideWifiOff' },
    title: 'offline',
    heading: 'offlineHeading',
    text: 'offlineText',
    retry: true,
    home: false,
  },
};

/** Accepts the readable kinds and their HTTP-style aliases; anything else is "not found". */
export function errorKind(value: string | null): ErrorKind {
  switch (value) {
    case 'server':
    case '500':
      return 'server';
    case 'unavailable':
    case '503':
      return 'unavailable';
    case 'unexpected':
    case 'offline':
      return value;
    default:
      return 'not-found';
  }
}
