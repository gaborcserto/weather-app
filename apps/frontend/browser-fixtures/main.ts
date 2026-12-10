import { Component, provideAppInitializer } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';

import { App } from '../src/app/app';
import { routes } from '../src/app/app.routes';
import { provideGateway } from '../src/app/core/http/gateway';
import { Home } from '../src/app/home/home';
import { Shell } from '../src/app/shell/shell';
import { AutocompleteFixture } from './autocomplete-fixture';
import { fixtureGateway } from './fixture-gateway';
import { seedPresentationState } from './presentation-state';

/** The production dashboard, optionally preceded by the isolated autocomplete design fixture. */
@Component({
  selector: 'app-fixture',
  imports: [Home, AutocompleteFixture],
  template: `@if (autocomplete) {
      <app-autocomplete-fixture />
    }
    <app-home />`,
})
class Fixture {
  readonly autocomplete = new URLSearchParams(location.search).has('autocomplete');
}

bootstrapApplication(App, {
  providers: [
    provideRouter([
      {
        path: '',
        component: Shell,
        children: [
          { path: '', component: Fixture },
          ...(routes[0]?.children ?? []).filter((route) => route.path !== ''),
        ],
      },
      // Error and wildcard routes match the production configuration.
      ...routes.slice(1),
    ]),
    // A fixture interceptor answers Gateway requests; preferences are not persisted so every URL
    // renders deterministic state.
    provideGateway(fixtureGateway),
    provideAppInitializer(seedPresentationState),
  ],
}).catch(console.error);
