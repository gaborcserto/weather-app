import { afterEach, describe, expect, it, vi } from 'vitest';

import { providerJsonRequest } from './provider-json-request';

describe('providerJsonRequest', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('classifies an abort during an unbounded JSON body read as a timeout', async () => {
    const response = new Response('{}');
    const caller = new AbortController();

    let rejectBody: (error: Error) => void = () => {
      throw new Error('Body read did not start');
    };

    vi.spyOn(response, 'json').mockImplementation(
      () =>
        new Promise<unknown>((_resolve, reject) => {
          rejectBody = reject;
        }),
    );

    vi.spyOn(global, 'fetch').mockResolvedValue(response);

    const result = providerJsonRequest(new URL('https://example.com'), 1000, caller.signal);
    await Promise.resolve();
    caller.abort();
    rejectBody(new Error('Body read aborted'));

    await expect(result).rejects.toMatchObject({ code: 'TIMEOUT' });
  });

  it('cancels a request when its enclosing operation aborts', async () => {
    const caller = new AbortController();
    const fetch = vi.spyOn(global, 'fetch').mockImplementation((_url, options) => {
      const signal = options?.signal;

      return new Promise((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
      });
    });

    const result = providerJsonRequest(new URL('https://example.com'), undefined, caller.signal);
    const assertion = expect(result).rejects.toMatchObject({ code: 'TIMEOUT' });
    caller.abort(new Error('deadline'));
    await assertion;

    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('sends the given headers without following redirects and bounds the body size', async () => {
    const fetch = vi.spyOn(global, 'fetch').mockResolvedValue(new Response('{"padding":"xxxx"}'));
    const headers = { 'User-Agent': 'example-agent/1.0' };

    const result = providerJsonRequest(new URL('https://example.com'), 1000, undefined, {
      headers,
      maxBytes: 8,
    });

    await expect(result).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
    expect(fetch).toHaveBeenCalledWith(
      new URL('https://example.com'),
      expect.objectContaining({ headers, redirect: 'manual' }),
    );
  });
});
