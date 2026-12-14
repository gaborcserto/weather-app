import { inject } from '@angular/core';
import { NavigationError, RedirectCommand, Router } from '@angular/router';

import { Connectivity } from './connectivity';

// Try again reloads the requested URL kept in the address bar; a plain reload would restore the
// error page from history state.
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
