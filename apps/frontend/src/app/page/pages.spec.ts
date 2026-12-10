import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { afterEach, describe, expect, it } from 'vitest';

import { routes } from '../app.routes';
import { NewsApi } from '../news/news-api';

describe('supporting pages', () => {
  afterEach(() => {
    localStorage.removeItem('weather-app.theme');
    localStorage.removeItem('weather-app.language');
    delete document.documentElement.dataset['theme'];
  });

  it('handles an unsupported news source explicitly', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        // An empty registry: the requested source is not offered.
        { provide: NewsApi, useValue: { sources: () => of({ sources: [] }) } },
      ],
    });
    const harness = await RouterTestingHarness.create('/news/unsupported');
    expect(harness.routeNativeElement?.textContent).toContain('unavailable');
  });

  it('uses the not-found page for the removed settings route', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter(routes)] });
    const harness = await RouterTestingHarness.create('/settings');
    expect(harness.routeNativeElement?.textContent).toContain('This page has drifted away');
  });
});
