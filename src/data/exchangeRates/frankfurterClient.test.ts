import {
  createFrankfurterClient,
  FRANKFURTER_BASE_URL,
  parseRatesResponse,
  RateFetchError,
} from './frankfurterClient';

const TODAY = '2026-12-07';
const NOW = new Date('2026-12-07T10:00:00.000Z');

const record = (quote: string, rate: number, date = '2026-12-07', base = 'INR') => ({
  date,
  base,
  quote,
  rate,
});

function respond(body: unknown, status = 200) {
  return jest.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  });
}

async function failureOf(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('Expected a failure');
}

describe('parseRatesResponse', () => {
  it('reads every requested quote, ignoring the identity rate and extra quotes', () => {
    const body = [record('INR', 1), record('USD', 0.012), record('EUR', 0.011), record('JPY', 1.8)];
    expect(parseRatesResponse(body, 'INR', ['USD', 'EUR'], TODAY)).toEqual({
      base: 'INR',
      observedOn: '2026-12-07',
      rates: { USD: 0.012, EUR: 0.011 },
    });
  });

  it('dates the table by its oldest rate', () => {
    const body = [record('USD', 0.012, '2026-12-05'), record('EUR', 0.011, '2026-12-06')];
    expect(parseRatesResponse(body, 'INR', ['USD', 'EUR'], TODAY).observedOn).toBe('2026-12-05');
  });

  it.each([
    ['not a list', { rates: { USD: 0.012 } }],
    ['a missing quote', [record('USD', 0.012)]],
    ['a repeated quote', [record('USD', 0.012), record('USD', 0.013), record('EUR', 0.011)]],
    ['another base', [record('USD', 0.012, TODAY, 'EUR'), record('EUR', 0.011)]],
    ['a zero rate', [record('USD', 0), record('EUR', 0.011)]],
    ['a negative rate', [record('USD', -1), record('EUR', 0.011)]],
    ['a rate that is not a number', [record('USD', 'x' as unknown as number), record('EUR', 1)]],
    ['a malformed date', [record('USD', 0.012, '7/12/2026'), record('EUR', 0.011)]],
    ['a date in the future', [record('USD', 0.012, '2026-12-09'), record('EUR', 0.011)]],
    ['an empty list', []],
  ])('rejects %s', (_case, body) => {
    expect(() => parseRatesResponse(body, 'INR', ['USD', 'EUR'], TODAY)).toThrow(
      expect.objectContaining({ kind: 'invalid-response' }),
    );
  });

  it('accepts tomorrow’s date (time zones)', () => {
    const body = [record('USD', 0.012, '2026-12-08')];
    expect(parseRatesResponse(body, 'INR', ['USD'], TODAY).observedOn).toBe('2026-12-08');
  });
});

describe('Frankfurter client', () => {
  it('asks only for the base and the quotes needed', async () => {
    const fetch = respond([record('USD', 0.012), record('EUR', 0.011)]);
    const client = createFrankfurterClient({ fetch, now: () => NOW });

    const table = await client.fetchLatest('INR', ['USD', 'EUR', 'USD', 'INR']);
    expect(table.rates).toEqual({ USD: 0.012, EUR: 0.011 });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toBe(`${FRANKFURTER_BASE_URL}/rates?base=INR&quotes=USD,EUR`);
    expect(FRANKFURTER_BASE_URL).toBe('https://api.frankfurter.dev/v2');
  });

  it('refuses a request without another currency', async () => {
    const fetch = respond([]);
    const client = createFrankfurterClient({ fetch });
    await expect(client.fetchLatest('INR', ['INR'])).rejects.toThrow(RangeError);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('reports error statuses', async () => {
    const client = createFrankfurterClient({ fetch: respond({ message: 'busy' }, 503) });
    expect(await failureOf(client.fetchLatest('INR', ['USD']))).toMatchObject({
      kind: 'http',
      status: 503,
    });
  });

  it('reports a body that is not JSON', async () => {
    const fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.reject(new SyntaxError('Unexpected token')),
    });
    const client = createFrankfurterClient({ fetch });
    expect(await failureOf(client.fetchLatest('INR', ['USD']))).toMatchObject({
      kind: 'invalid-response',
    });
  });

  it('reports network failures', async () => {
    const fetch = jest.fn().mockRejectedValue(new TypeError('Network request failed'));
    const client = createFrankfurterClient({ fetch });
    const error = await failureOf(client.fetchLatest('INR', ['USD']));
    expect(error).toBeInstanceOf(RateFetchError);
    expect(error).toMatchObject({ kind: 'network' });
  });

  it('gives up after the timeout', async () => {
    jest.useFakeTimers();
    try {
      const fetch = jest.fn(
        (_url: string, { signal }: { signal: AbortSignal }) =>
          new Promise<never>((_resolve, reject) => {
            signal.addEventListener('abort', () => reject(new Error('Aborted')));
          }),
      );
      const client = createFrankfurterClient({ fetch, timeoutMs: 10_000 });
      const pending = failureOf(client.fetchLatest('INR', ['USD']));
      jest.advanceTimersByTime(10_000);
      expect(await pending).toMatchObject({ kind: 'timeout' });
    } finally {
      jest.useRealTimers();
    }
  });

  it('reports a timeout while reading the answer as a timeout', async () => {
    jest.useFakeTimers();
    try {
      const fetch = jest.fn((_url: string, { signal }: { signal: AbortSignal }) =>
        Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            new Promise<never>((_resolve, reject) => {
              signal.addEventListener('abort', () => reject(new Error('Aborted')));
            }),
        }),
      );
      const client = createFrankfurterClient({ fetch, timeoutMs: 10_000 });
      const pending = failureOf(client.fetchLatest('INR', ['USD']));
      await Promise.resolve();
      jest.advanceTimersByTime(10_000);
      expect(await pending).toMatchObject({ kind: 'timeout' });
    } finally {
      jest.useRealTimers();
    }
  });

  it('validates the answer against the request', async () => {
    const client = createFrankfurterClient({
      fetch: respond([record('USD', 0.012)]),
      now: () => NOW,
    });
    expect(await failureOf(client.fetchLatest('INR', ['USD', 'AED']))).toMatchObject({
      kind: 'invalid-response',
    });
  });
});
