import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { provideGateway } from '../core/http/gateway';
import { CalendarApi } from './calendar-api';

function setup(): { http: HttpTestingController } {
  TestBed.configureTestingModule({ providers: [provideGateway(), provideHttpClientTesting()] });

  return { http: TestBed.inject(HttpTestingController) };
}

describe('CalendarApi', () => {
  it('decodes independently available, unsupported and unavailable sections', async () => {
    const { http } = setup();
    const result = firstValueFrom(TestBed.inject(CalendarApi).day('2026-12-09', 'HU'));
    const request = http.expectOne((candidate) => candidate.url === '/api/v1/calendar/day');

    expect(request.request.params.get('date')).toBe('2026-12-09');
    request.flush({
      date: '2026-12-09',
      countryCode: 'HU',
      namedays: { status: 'available', primary: ['Natália'], secondary: [] },
      holidays: { status: 'unavailable', reason: 'PROVIDER_TIMEOUT' },
    });

    await expect(result).resolves.toMatchObject({
      namedays: { primary: ['Natália'] },
      holidays: { status: 'unavailable' },
    });
  });

  it('rejects an unknown section status', async () => {
    const { http } = setup();
    const result = firstValueFrom(TestBed.inject(CalendarApi).day('2026-12-09', 'HU'));
    http
      .expectOne((candidate) => candidate.url === '/api/v1/calendar/day')
      .flush({
        date: '2026-12-09',
        countryCode: 'HU',
        namedays: { status: 'maybe' },
        holidays: { status: 'unsupported' },
      });

    await expect(result).rejects.toMatchObject({ kind: 'invalid-response' });
  });
});
