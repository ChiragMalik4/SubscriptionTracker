import {
  createExchangeRateCacheRepository,
  EXCHANGE_RATES_STORAGE_KEY,
  type RateCache,
} from '@/data/exchangeRates/exchangeRateCache';
import { type ExchangeRateClient, RateFetchError } from '@/data/exchangeRates/frankfurterClient';
import { createMemoryKeyValueStorage } from '@/data/storage/memoryKeyValueStorage';
import { type RateTable } from '@/domain/money/exchange';
import { type CurrencyCode } from '@/domain/money/money';

import { createExchangeRateStore, selectRatesView } from './exchangeRateStore';

const HOUR = 60 * 60 * 1000;
const START = new Date('2026-12-07T10:00:00.000Z');

const RATES: Partial<Record<CurrencyCode, number>> = { USD: 0.012, EUR: 0.011, GBP: 0.0095 };

function setup(initial: Record<string, string> = {}) {
  let clock = START.getTime();
  const storage = createMemoryKeyValueStorage(initial);
  const fetchLatest = jest.fn(
    (base: CurrencyCode, quotes: readonly CurrencyCode[]): Promise<RateTable> =>
      Promise.resolve({
        base,
        observedOn: '2026-12-07',
        rates: Object.fromEntries(quotes.map((q) => [q, RATES[q] ?? 1])),
      }),
  );
  const client: ExchangeRateClient = { fetchLatest };
  const store = createExchangeRateStore(createExchangeRateCacheRepository(storage), client, {
    now: () => new Date(clock),
  });
  return {
    store,
    storage,
    fetchLatest,
    advance: (ms: number) => (clock += ms),
    stored: () => JSON.parse(storage.snapshot()[EXCHANGE_RATES_STORAGE_KEY] ?? 'null'),
  };
}

describe('exchange rate store', () => {
  it('fetches missing rates once, caches them and reuses them', async () => {
    const { store, fetchLatest, stored } = setup();

    expect(await store.getState().ensureRates('INR', ['USD', 'EUR'])).toBe('updated');
    expect(fetchLatest).toHaveBeenCalledWith('INR', ['USD', 'EUR']);
    expect(store.getState().cache.INR?.table.rates).toEqual({ USD: 0.012, EUR: 0.011 });
    expect(stored().tables.INR.rates).toEqual({ USD: 0.012, EUR: 0.011 });

    expect(await store.getState().ensureRates('INR', ['USD'])).toBe('fresh');
    expect(fetchLatest).toHaveBeenCalledTimes(1);
  });

  it('makes no request when every currency is the display currency', async () => {
    const { store, fetchLatest } = setup();
    expect(await store.getState().ensureRates('INR', ['INR'])).toBe('fresh');
    expect(await store.getState().ensureRates('INR', [])).toBe('fresh');
    expect(fetchLatest).not.toHaveBeenCalled();
  });

  it('fetches again when a new currency appears', async () => {
    const { store, fetchLatest } = setup();
    await store.getState().ensureRates('INR', ['USD']);
    expect(await store.getState().ensureRates('INR', ['USD', 'GBP'])).toBe('updated');
    expect(fetchLatest).toHaveBeenLastCalledWith('INR', ['USD', 'GBP']);
  });

  it('refreshes after 12 hours', async () => {
    const { store, fetchLatest, advance } = setup();
    await store.getState().ensureRates('INR', ['USD']);
    advance(12 * HOUR - 1);
    expect(await store.getState().ensureRates('INR', ['USD'])).toBe('fresh');
    advance(1);
    expect(await store.getState().ensureRates('INR', ['USD'])).toBe('updated');
    expect(fetchLatest).toHaveBeenCalledTimes(2);
  });

  it('refreshes rates fetched "in the future" after the clock is turned back', async () => {
    const { store, fetchLatest, advance } = setup();
    await store.getState().ensureRates('INR', ['USD']);
    advance(-HOUR);
    expect(await store.getState().ensureRates('INR', ['USD'])).toBe('updated');
    expect(store.getState().cache.INR?.fetchedAt).toBe(
      new Date(START.getTime() - HOUR).toISOString(),
    );
    expect(fetchLatest).toHaveBeenCalledTimes(2);
  });

  it('shares one request between simultaneous calls', async () => {
    const { store, fetchLatest } = setup();
    const outcomes = await Promise.all([
      store.getState().ensureRates('INR', ['USD']),
      store.getState().ensureRates('INR', ['USD']),
      store.getState().ensureRates('INR', ['USD']),
    ]);
    expect(fetchLatest).toHaveBeenCalledTimes(1);
    expect(outcomes).toEqual(['updated', 'fresh', 'fresh']);
  });

  it('starts from the cached rates without fetching while they are recent', async () => {
    const cache: RateCache = {
      INR: {
        table: { base: 'INR', observedOn: '2026-12-07', rates: { USD: 0.012 } },
        fetchedAt: new Date(START.getTime() - HOUR).toISOString(),
      },
    };
    const first = setup();
    await first.store.getState().ensureRates('INR', ['USD']);
    const { store, fetchLatest } = setup(first.storage.snapshot());
    await store.getState().hydrate();
    expect(store.getState().cache.INR?.table).toEqual(cache.INR?.table);
    expect(await store.getState().ensureRates('INR', ['USD'])).toBe('fresh');
    expect(fetchLatest).not.toHaveBeenCalled();
  });

  describe('failures', () => {
    it('keeps the cached rates, records the failure and backs off for 5 minutes', async () => {
      const { store, fetchLatest, advance } = setup();
      await store.getState().ensureRates('INR', ['USD']);
      const cached = store.getState().cache.INR;
      advance(12 * HOUR);
      fetchLatest.mockRejectedValueOnce(new RateFetchError('network', 'offline'));

      expect(await store.getState().ensureRates('INR', ['USD'])).toBe('failed');
      expect(store.getState().cache.INR).toBe(cached);
      expect(store.getState().failures.INR).toEqual({
        at: new Date(START.getTime() + 12 * HOUR).toISOString(),
        kind: 'network',
      });

      // 5 minutes, less a 15 s allowance for how long the failed request took.
      advance(5 * 60 * 1000 - 15 * 1000 - 1);
      expect(await store.getState().ensureRates('INR', ['USD'])).toBe('waiting');
      advance(1);
      expect(await store.getState().ensureRates('INR', ['USD'])).toBe('updated');
      expect(store.getState().failures.INR).toBeUndefined();
      expect(fetchLatest).toHaveBeenCalledTimes(3);
    });

    it('retries at the next 5-minute sync even when the failed request was slow', async () => {
      const { store, fetchLatest, advance } = setup();
      // The sync starts now; the request times out 10 s later, when the failure is recorded.
      fetchLatest.mockImplementationOnce(() => {
        advance(10 * 1000);
        return Promise.reject(new RateFetchError('timeout', 'slow'));
      });
      expect(await store.getState().ensureRates('INR', ['USD'])).toBe('failed');

      // The next sync runs 5 minutes after the previous one started.
      advance(5 * 60 * 1000 - 10 * 1000);
      expect(await store.getState().ensureRates('INR', ['USD'])).toBe('updated');
      expect(fetchLatest).toHaveBeenCalledTimes(2);
    });

    it('doesn’t hold retries back for a failure dated in the future (clock turned back)', async () => {
      const { store, fetchLatest, advance } = setup();
      fetchLatest.mockRejectedValueOnce(new RateFetchError('network', 'offline'));
      await store.getState().ensureRates('INR', ['USD']);
      advance(-HOUR);
      expect(await store.getState().ensureRates('INR', ['USD'])).toBe('updated');
      expect(fetchLatest).toHaveBeenCalledTimes(2);
    });

    it('lets the user refresh at once, regardless of age and backoff', async () => {
      const { store, fetchLatest } = setup();
      fetchLatest.mockRejectedValueOnce(new RateFetchError('timeout', 'slow'));
      await store.getState().ensureRates('INR', ['USD']);
      expect(await store.getState().ensureRates('INR', ['USD'], { force: true })).toBe('updated');
      expect(await store.getState().ensureRates('INR', ['USD'], { force: true })).toBe('updated');
      expect(fetchLatest).toHaveBeenCalledTimes(3);
    });

    it('treats unexpected errors as network failures and still resolves', async () => {
      const { store, fetchLatest } = setup();
      fetchLatest.mockRejectedValueOnce(new Error('boom'));
      expect(await store.getState().ensureRates('INR', ['USD'])).toBe('failed');
      expect(store.getState().failures.INR?.kind).toBe('network');
    });

    it('keeps fetched rates for the session when they can’t be cached', async () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const storage = createMemoryKeyValueStorage();
      const store = createExchangeRateStore(
        createExchangeRateCacheRepository({
          ...storage,
          setItem: () => Promise.reject(new Error('Disk full')),
        }),
        {
          fetchLatest: (base) =>
            Promise.resolve({ base, observedOn: '2026-12-07', rates: { USD: 1 } }),
        },
      );
      expect(await store.getState().ensureRates('INR', ['USD'])).toBe('updated');
      expect(store.getState().cache.INR).toBeDefined();
      warn.mockRestore();
    });
  });

  it('clears the cache, and a request in flight never writes it back', async () => {
    const { store, fetchLatest, storage } = setup();
    await store.getState().ensureRates('INR', ['USD']);
    let release: (table: RateTable) => void = () => {};
    fetchLatest.mockImplementationOnce(() => new Promise((resolve) => (release = resolve)));
    const pending = store.getState().ensureRates('INR', ['EUR']);
    await Promise.resolve();

    await store.getState().clear();
    release({ base: 'INR', observedOn: '2026-12-07', rates: { EUR: 0.011 } });
    await pending;

    expect(store.getState().cache).toEqual({});
    expect(storage.snapshot()[EXCHANGE_RATES_STORAGE_KEY]).toBeUndefined();
  });
});

describe('exchange rate store — clearing during start-up', () => {
  it('never brings back cached rates that were being read when Clear All ran', async () => {
    const first = setup();
    await first.store.getState().ensureRates('INR', ['USD']);
    const { store, storage } = setup(first.storage.snapshot());

    const hydrating = store.getState().hydrate();
    await store.getState().clear();
    await hydrating;

    expect(store.getState().cache).toEqual({});
    expect(storage.snapshot()[EXCHANGE_RATES_STORAGE_KEY]).toBeUndefined();
  });
});

describe('selectRatesView', () => {
  const at = START;
  const entry = (base: CurrencyCode, rates: Partial<Record<CurrencyCode, number>>, ageMs = 0) => ({
    table: { base, observedOn: '2026-12-07', rates },
    fetchedAt: new Date(at.getTime() - ageMs).toISOString(),
  });

  it('uses the display currency’s own table', () => {
    const cache = { INR: entry('INR', { USD: 0.012 }), USD: entry('USD', { INR: 83 }) };
    const view = selectRatesView({ cache, failures: {}, refreshing: {} }, 'INR', ['USD'], at);
    expect(view).toMatchObject({
      rates: cache.INR.table,
      missing: [],
      stale: false,
      failure: null,
    });
  });

  it('falls back to the newest other table through cross rates', () => {
    const cache = {
      INR: entry('INR', { USD: 0.012, EUR: 0.011 }, HOUR),
      GBP: entry('GBP', { INR: 105 }, 2 * HOUR),
    };
    const view = selectRatesView(
      { cache, failures: {}, refreshing: {} },
      'EUR',
      ['USD', 'INR'],
      at,
    );
    expect(view.rates).toBe(cache.INR.table);
    expect(view.missing).toEqual([]);
  });

  it('lists currencies it can’t convert', () => {
    const cache = { INR: entry('INR', { USD: 0.012 }) };
    const view = selectRatesView(
      { cache, failures: {}, refreshing: {} },
      'INR',
      ['USD', 'AED'],
      at,
    );
    expect(view.missing).toEqual(['AED']);
    const none = selectRatesView({ cache: {}, failures: {}, refreshing: {} }, 'INR', ['USD'], at);
    expect(none).toMatchObject({ rates: null, fetchedAt: null, missing: ['USD'], stale: false });
  });

  it('marks rates fetched more than 48 hours ago as stale, and reports failures', () => {
    const failure = { at: at.toISOString(), kind: 'network' as const };
    const fresh = { INR: entry('INR', { USD: 0.012 }, 48 * HOUR) };
    const old = { INR: entry('INR', { USD: 0.012 }, 48 * HOUR + 1) };
    expect(
      selectRatesView({ cache: fresh, failures: {}, refreshing: {} }, 'INR', [], at).stale,
    ).toBe(false);
    const view = selectRatesView(
      { cache: old, failures: { INR: failure }, refreshing: { INR: true } },
      'INR',
      ['USD'],
      at,
    );
    expect(view).toMatchObject({ stale: true, failure, refreshing: true });
  });
});
