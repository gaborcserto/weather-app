import { inject } from '@angular/core';
import { NavigationError, RedirectCommand, Router } from '@angular/router';

import { Connectivity } from './connectivity';

/**
 * A route that cannot load (typically a lazy chunk while offline or after a new deployment) shows
 * the matching error page. The address bar keeps the requested URL, which the error page's Try
 * again reloads (a plain browser reload restores the error page from the history state instead).
 * Error details are not displayed; the default handler still reports them to the console.
 */
export function navigationErrorRedirect(error: NavigationError): RedirectCommand | undefined {
  const router = inject(Router);

  // The error page is eager, so this only guards against a redirect loop.
  if (error.url.startsWith('/error/')) {
    return undefined;
  }

  const kind = inject(Connectivity).online() ? 'unexpected' : 'offline';

  console.error('Navigation failed', error.url);

  return new RedirectCommand(router.parseUrl(`/error/${kind}`), { browserUrl: error.url });
}
