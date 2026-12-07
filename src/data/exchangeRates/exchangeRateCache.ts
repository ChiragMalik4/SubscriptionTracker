import { z } from 'zod';

import { type KeyValueStorage } from '@/data/storage/keyValueStorage';
import { isIsoDate } from '@/domain/date/isoDate';
import { type RateTable } from '@/domain/money/exchange';
import { type CurrencyCode, isCurrencyCode, SUPPORTED_CURRENCIES } from '@/domain/money/money';

/**
 * Locally cached exchange rates, one table per base currency. The cache is not user data: it is
 * never backed up or exported, a damaged one is simply ignored (and replaced by the next fetch),
 * and Clear All deletes it.
 */
export const EXCHANGE_RATES_STORAGE_KEY = 'subtrack/exchange-rates';
export const EXCHANGE_RATES_CACHE_VERSION = 1;

/** A table and when it was fetched (ISO timestamp). */
export type CachedRates = { table: RateTable; fetchedAt: string };
export type RateCache = Partial<Record<CurrencyCode, CachedRates>>;

const ratesSchema = z.record(z.string(), z.number().positive().finite());
const cachedSchema = z.object({
  observedOn: z.string().refine(isIsoDate),
  fetchedAt: z.iso.datetime(),
  rates: ratesSchema,
});
const cacheSchema = z.object({
  version: z.literal(EXCHANGE_RATES_CACHE_VERSION),
  tables: z.record(z.string(), z.unknown()),
});

export interface ExchangeRateCacheRepository {
  /** The cached tables; empty when there are none or the cache can't be read. Never throws. */
  load(): Promise<RateCache>;
  save(cache: RateCache): Promise<void>;
  clear(): Promise<void>;
}

/** Keeps only well-formed tables for supported currencies (anything else is dropped). */
export function parseRateCache(raw: string | null): RateCache {
  if (raw === null) return {};
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return {};
  }
  const envelope = cacheSchema.safeParse(json);
  if (!envelope.success) return {};
  const cache: RateCache = {};
  for (const [base, value] of Object.entries(envelope.data.tables)) {
    const entry = cachedSchema.safeParse(value);
    if (!isCurrencyCode(base) || !entry.success) continue;
    const rates: Partial<Record<CurrencyCode, number>> = {};
    for (const quote of SUPPORTED_CURRENCIES) {
      const rate = entry.data.rates[quote];
      if (quote !== base && rate !== undefined) rates[quote] = rate;
    }
    cache[base] = {
      table: { base, observedOn: entry.data.observedOn, rates },
      fetchedAt: entry.data.fetchedAt,
    };
  }
  return cache;
}

export function serializeRateCache(cache: RateCache): string {
  const tables: Record<string, unknown> = {};
  for (const base of SUPPORTED_CURRENCIES) {
    const entry = cache[base];
    if (entry) {
      tables[base] = {
        observedOn: entry.table.observedOn,
        fetchedAt: entry.fetchedAt,
        rates: entry.table.rates,
      };
    }
  }
  return JSON.stringify({ version: EXCHANGE_RATES_CACHE_VERSION, tables });
}

export function createExchangeRateCacheRepository(
  storage: KeyValueStorage,
): ExchangeRateCacheRepository {
  return {
    async load() {
      try {
        return parseRateCache(await storage.getItem(EXCHANGE_RATES_STORAGE_KEY));
      } catch (error) {
        console.warn('Could not read cached exchange rates', error);
        return {};
      }
    },
    save: (cache) => storage.setItem(EXCHANGE_RATES_STORAGE_KEY, serializeRateCache(cache)),
    clear: () => storage.removeItem(EXCHANGE_RATES_STORAGE_KEY),
  };
}
