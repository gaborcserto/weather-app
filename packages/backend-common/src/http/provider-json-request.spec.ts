import { providerJsonRequest } from './provider-json-request';

describe('providerJsonRequest', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('classifies an abort during an unbounded JSON body read as a timeout', async () => {
    const response = new Response('{}');
    const caller = new AbortController();

    let rejectBody: (error: Error) => void = () => {
      throw new Error('Body read did not start');
    };

    jest.spyOn(response, 'json').mockImplementation(
      () =>
        new Promise<unknown>((_resolve, reject) => {
          rejectBody = reject;
        }),
    );

    jest.spyOn(global, 'fetch').mockResolvedValue(response);

    const result = providerJsonRequest(new URL('https://example.com'), 1000, caller.signal);
    await Promise.resolve();
    caller.abort();
    rejectBody(new Error('Body read aborted'));

    await expect(result).rejects.toMatchObject({ code: 'TIMEOUT' });
  });

  it('cancels a request when its enclosing operation aborts', async () => {
    const caller = new AbortController();
    const fetch = jest.spyOn(global, 'fetch').mockImplementation((_url, options) => {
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
});
