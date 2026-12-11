import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { TitleStrategy, provideRouter, withNavigationErrorHandler } from '@angular/router';

import { routes } from './app.routes';
import { provideGateway } from './core/http/gateway';
import { LocalizedTitleStrategy } from './core/localized-title-strategy';
import { navigationErrorRedirect } from './core/navigation-errors';
import { provideLocationEnrichment } from './location/location-enrichment';
import { providePreferences } from './preferences/preferences-sync';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withNavigationErrorHandler(navigationErrorRedirect)),
    provideGateway(),
    providePreferences(),
    provideLocationEnrichment(),
    { provide: TitleStrategy, useClass: LocalizedTitleStrategy },
  ],
};
