import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RequestSpacer, RequestSpacingError } from './request-spacer';

describe('RequestSpacer', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: 10_000 });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts the first request at once and spaces later ones by the interval', async () => {
    const spacer = new RequestSpacer(1000);
    const starts: number[] = [];
    const record = () => starts.push(Date.now());

    const requests = [0, 1, 2].map(() =>
      spacer.reserve(5000, new AbortController().signal).then(record),
    );
    await vi.runAllTimersAsync();
    await Promise.all(requests);

    expect(starts).toEqual([10_000, 11_000, 12_000]);
  });

  it('does not delay a request when the interval has already passed', async () => {
    const spacer = new RequestSpacer(1000);

    await spacer.reserve(0, new AbortController().signal);
    vi.advanceTimersByTime(1500);

    await expect(spacer.reserve(0, new AbortController().signal)).resolves.toBeUndefined();
  });

  it('refuses a request that would wait longer than allowed without taking a slot', async () => {
    const spacer = new RequestSpacer(1000);
    const signal = new AbortController().signal;

    await spacer.reserve(0, signal);

    await expect(spacer.reserve(999, signal)).rejects.toBeInstanceOf(RequestSpacingError);

    const next = spacer.reserve(1000, signal);
    await vi.advanceTimersByTimeAsync(1000);

    await expect(next).resolves.toBeUndefined();
    expect(Date.now()).toBe(11_000);
  });

  it('keeps an abandoned reservation, so cancelling never shortens the spacing', async () => {
    const spacer = new RequestSpacer(1000);
    const controller = new AbortController();

    await spacer.reserve(0, new AbortController().signal);
    const abandoned = spacer.reserve(5000, controller.signal);
    controller.abort(new Error('cancelled'));

    await expect(abandoned).rejects.toThrow('cancelled');

    const next = spacer.reserve(5000, new AbortController().signal);
    await vi.advanceTimersByTimeAsync(2000);

    await expect(next).resolves.toBeUndefined();
    expect(Date.now()).toBe(12_000);
  });

  it('rejects an invalid interval', () => {
    expect(() => new RequestSpacer(-1)).toThrow('Invalid request interval');
  });
});
