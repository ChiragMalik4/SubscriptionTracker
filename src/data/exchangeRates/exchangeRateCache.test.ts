import { createMemoryKeyValueStorage } from '@/data/storage/memoryKeyValueStorage';

import {
  createExchangeRateCacheRepository,
  EXCHANGE_RATES_STORAGE_KEY,
  parseRateCache,
  type RateCache,
} from './exchangeRateCache';

const cache: RateCache = {
  INR: {
    table: { base: 'INR', observedOn: '2026-12-06', rates: { USD: 0.012, EUR: 0.011 } },
    fetchedAt: '2026-12-07T08:00:00.000Z',
  },
  USD: {
    table: { base: 'USD', observedOn: '2026-12-06', rates: { INR: 83.3 } },
    fetchedAt: '2026-12-07T09:00:00.000Z',
  },
};

describe('exchange rate cache', () => {
  it('saves and loads tables per base', async () => {
    const storage = createMemoryKeyValueStorage();
    const repository = createExchangeRateCacheRepository(storage);
    expect(await repository.load()).toEqual({});

    await repository.save(cache);
    expect(JSON.parse(storage.snapshot()[EXCHANGE_RATES_STORAGE_KEY]!)).toMatchObject({
      version: 1,
      tables: { INR: { observedOn: '2026-12-06', rates: { USD: 0.012, EUR: 0.011 } } },
    });
    expect(await repository.load()).toEqual(cache);
  });

  it('clears the cache', async () => {
    const storage = createMemoryKeyValueStorage();
    const repository = createExchangeRateCacheRepository(storage);
    await repository.save(cache);
    await repository.clear();
    expect(storage.snapshot()[EXCHANGE_RATES_STORAGE_KEY]).toBeUndefined();
  });

  it('ignores a damaged cache rather than failing (rates are fetched again)', () => {
    expect(parseRateCache('{not json')).toEqual({});
    expect(parseRateCache(JSON.stringify({ version: 2, tables: {} }))).toEqual({});
    expect(parseRateCache(JSON.stringify([1, 2]))).toEqual({});
  });

  it('keeps the readable tables and drops bad ones, bad rates and unknown currencies', () => {
    const raw = JSON.stringify({
      version: 1,
      tables: {
        INR: {
          observedOn: '2026-12-06',
          fetchedAt: '2026-12-07T08:00:00.000Z',
          rates: { USD: 0.012, JPY: 1.8, INR: 1 },
        },
        EUR: { observedOn: 'yesterday', fetchedAt: '2026-12-07T08:00:00.000Z', rates: {} },
        GBP: { observedOn: '2026-12-06', fetchedAt: '2026-12-07T08:00:00.000Z', rates: { X: -1 } },
        XYZ: { observedOn: '2026-12-06', fetchedAt: '2026-12-07T08:00:00.000Z', rates: {} },
      },
    });
    expect(parseRateCache(raw)).toEqual({
      INR: {
        table: { base: 'INR', observedOn: '2026-12-06', rates: { USD: 0.012 } },
        fetchedAt: '2026-12-07T08:00:00.000Z',
      },
    });
  });

  it('loads nothing when storage can’t be read', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const repository = createExchangeRateCacheRepository({
      getItem: () => Promise.reject(new Error('I/O error')),
      setItem: () => Promise.resolve(),
      removeItem: () => Promise.resolve(),
    });
    expect(await repository.load()).toEqual({});
    warn.mockRestore();
  });
});
