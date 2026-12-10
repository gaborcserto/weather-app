import { describe, expect, it } from 'vitest';

import { ProviderBudget } from '@weather-news/backend-common';

describe('ProviderBudget', () => {
  it('counts attempts, enforces cooldown and recovers after the rolling window', () => {
    let now = 0;
    const budget = new ProviderBudget(2, 3, 4, () => now);
    budget.take();
    budget.take();

    expect(() => budget.take()).toThrow('budget exhausted');

    now = 60_000;
    budget.take();
    budget.cooldown(1_000);

    expect(() => budget.take()).toThrow('budget exhausted');

    now = 3_600_000;
    budget.take();

    expect(() => budget.take()).toThrow('budget exhausted');

    now = 86_400_000;
    budget.take();
  });
});
