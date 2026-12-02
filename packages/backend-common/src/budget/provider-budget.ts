export class ProviderBudgetError extends Error {
  constructor(message = 'Weather provider budget exhausted') {
    super(message);
    this.name = 'ProviderBudgetError';
  }
}

export class ProviderBudget {
  private readonly attempts: number[] = [];
  private cooldownUntil = 0;

  constructor(
    private readonly minuteLimit: number,
    private readonly hourLimit: number,
    private readonly dayLimit: number,
    private readonly now: () => number = Date.now,
    private readonly message = 'Weather provider budget exhausted',
  ) {}

  take(): void {
    const now = this.now();

    while (this.attempts.length && this.attempts[0] <= now - 86400000) {
      this.attempts.shift();
    }

    if (
      now < this.cooldownUntil ||
      this.attempts.length >= this.dayLimit ||
      this.attempts.filter((time) => time > now - 3600000).length >= this.hourLimit ||
      this.attempts.filter((time) => time > now - 60000).length >= this.minuteLimit
    ) {
      throw new ProviderBudgetError(this.message);
    }

    this.attempts.push(now);
  }

  cooldown(delayMs: number): void {
    this.cooldownUntil = Math.max(this.cooldownUntil, this.now() + delayMs);
  }
}
