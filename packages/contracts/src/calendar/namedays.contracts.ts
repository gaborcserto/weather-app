export interface NamedaysRequest {
  readonly date: string;
  readonly countryCode: string;
}

export interface NamedaysTcpRequest extends NamedaysRequest {
  readonly requestId: string;
}

export type NamedaysResponse = NamedaysRequest &
  (
    | {
        readonly supported: true;
        readonly primary: readonly string[];
        readonly secondary: readonly string[];
      }
    | { readonly supported: false }
  );
