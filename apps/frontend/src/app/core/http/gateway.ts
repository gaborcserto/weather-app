import { DOCUMENT } from '@angular/common';
import {
  HttpClient,
  HttpInterceptorFn,
  HttpParams,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import {
  EnvironmentProviders,
  inject,
  Injectable,
  InjectionToken,
  makeEnvironmentProviders,
} from '@angular/core';
import { catchError, map, Observable, throwError, timeout } from 'rxjs';

import { toApiFailure } from './api-failure';
import { Decoder } from './decode';

/** Same-origin Gateway prefix; development proxies it to the local Gateway. */
export const API_BASE_URL = new InjectionToken<string>('API_BASE_URL', {
  providedIn: 'root',
  factory: () => '/api',
});

/** Upper bound for one Gateway round trip; the Gateway's own service timeouts are shorter. */
export const GATEWAY_TIMEOUT_MS = 15_000;

export type QueryParams = Readonly<Record<string, string | number>>;

/**
 * Typed access to the REST Gateway. Every response is decoded at runtime and every error is mapped
 * to an ApiFailure, so feature clients never see raw HTTP errors or unvalidated data.
 */
@Injectable({ providedIn: 'root' })
export class Gateway {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);
  private readonly window = inject(DOCUMENT).defaultView;

  get<T>(path: string, params: QueryParams, decode: Decoder<T>): Observable<T> {
    return this.decoded(
      this.http.get<unknown>(this.url(path), { params: new HttpParams({ fromObject: params }) }),
      decode,
    );
  }

  post<T>(path: string, body: unknown, decode: Decoder<T>): Observable<T> {
    return this.decoded(this.http.post<unknown>(this.url(path), body), decode);
  }

  private decoded<T>(request: Observable<unknown>, decode: Decoder<T>): Observable<T> {
    return request.pipe(
      timeout(GATEWAY_TIMEOUT_MS),
      map((body) => decode(body, 'response')),
      catchError((error: unknown) =>
        throwError(() => toApiFailure(error, this.window?.navigator.onLine ?? true)),
      ),
    );
  }

  private url(path: string): string {
    return `${this.baseUrl}${path}`;
  }
}

/** Attaches a correlation identifier the Gateway propagates to logs and error envelopes. */
export const correlationInterceptor: HttpInterceptorFn = (request, next) => {
  const baseUrl = inject(API_BASE_URL);

  // randomUUID exists only in secure contexts; without it the Gateway assigns an identifier.
  if (
    !request.url.startsWith(baseUrl) ||
    request.headers.has('x-request-id') ||
    typeof crypto.randomUUID !== 'function'
  ) {
    return next(request);
  }

  return next(request.clone({ setHeaders: { 'x-request-id': crypto.randomUUID() } }));
};

/** Extra interceptors run after correlation; browser fixtures use one to stand in for the Gateway. */
export function provideGateway(...interceptors: HttpInterceptorFn[]): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideHttpClient(withInterceptors([correlationInterceptor, ...interceptors])),
  ]);
}
