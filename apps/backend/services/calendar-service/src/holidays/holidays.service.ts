import { Inject, Injectable } from '@nestjs/common';

import {
  BoundedTtlCache,
  ConcurrencyLimiter,
  ProviderBudget,
  RequestCoalescer,
} from '@weather-news/backend-common';
import {
  validatePublicHolidaysRequest,
  type DataFreshness,
  type PublicHolidaysResponse,
} from '@weather-news/contracts';

import { holidaysConfig } from './holidays.config';
import {
  HOLIDAYS_PROVIDER,
  HolidaysProviderFailure,
  type AnnualHoliday,
  type HolidaysProvider,
} from './holidays.provider';

interface CachedYear {
  readonly holidays: readonly AnnualHoliday[];
  readonly freshness: DataFreshness;
}

type AnnualResult =
  | { readonly supported: true; readonly value: CachedYear }
  | { readonly supported: false };

@Injectable()
export class HolidaysService {
  private readonly config = holidaysConfig();
  private readonly cache = new BoundedTtlCache<CachedYear>(this.config.capacity);
  private readonly pending = new RequestCoalescer<AnnualResult>(this.config.inFlightLimit);
  private readonly limiter = new ConcurrencyLimiter(this.config.concurrency, 0);
  private readonly budget = new ProviderBudget(
    this.config.minuteBudget,
    this.config.hourBudget,
    this.config.dayBudget,
  );

  constructor(@Inject(HOLIDAYS_PROVIDER) private readonly provider: HolidaysProvider) {}

  async lookup(input: unknown): Promise<PublicHolidaysResponse> {
    const request = validatePublicHolidaysRequest(input);
    const year = request.date.slice(0, 4);
    const key = `${request.countryCode}:${year}`;
    const cached = this.cache.lookup(key);
    let result: AnnualResult;

    if (cached.status === 'fresh') {
      result = { supported: true, value: cached.value };
    } else {
      try {
        result = await this.pending.run(key, () => this.refresh(key, request.countryCode, year));
      } catch (error) {
        const retained = this.cache.lookup(key);
        if (retained.status === 'expired') {
          result = {
            supported: true,
            value: { ...retained.value, freshness: { ...retained.value.freshness, isStale: true } },
          };
        } else {
          return {
            ...request,
            status: 'unavailable',
            reason:
              error instanceof HolidaysProviderFailure ? error.reason : 'PROVIDER_UNAVAILABLE',
          };
        }
      }
    }

    if (!result.supported) {
      return { ...request, status: 'unsupported' };
    }

    return {
      ...request,
      status: 'available',
      holidays: result.value.holidays
        .filter((holiday) => holiday.date === request.date)
        .map(({ localName, englishName }) => ({ localName, englishName })),
      freshness: result.value.freshness,
    };
  }

  private async refresh(key: string, countryCode: string, year: string): Promise<AnnualResult> {
    return this.limiter.run(async () => {
      this.budget.take();
      let result;

      try {
        result = await this.provider.lookup(countryCode, year);
      } catch (error) {
        if (error instanceof HolidaysProviderFailure) {
          throw error;
        }

        throw new HolidaysProviderFailure('INTERNAL_ERROR');
      }

      if (!result.supported) {
        return result;
      }

      const retrievedAt = Date.now();

      const value: CachedYear = {
        holidays: result.holidays,
        freshness: {
          retrievedAt: new Date(retrievedAt).toISOString(),
          staleAt: new Date(retrievedAt + this.config.ttlMs).toISOString(),
          isStale: false,
        },
      };

      this.cache.set(key, value, this.config.ttlMs, this.config.retentionMs);

      return { supported: true, value };
    });
  }
}
