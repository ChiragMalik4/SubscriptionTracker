import { createStore, type StoreApi } from 'zustand/vanilla';

import {
  type CachedRates,
  type ExchangeRateCacheRepository,
  type RateCache,
} from '@/data/exchangeRates/exchangeRateCache';
import {
  type ExchangeRateClient,
  RateFetchError,
  type RateFetchErrorKind,
} from '@/data/exchangeRates/frankfurterClient';
import { rateBetween, type RateTable } from '@/domain/money/exchange';
import { type CurrencyCode } from '@/domain/money/money';

const HOUR = 60 * 60 * 1000;
/** Cached rates are refreshed once they are this old. */
export const RATES_REFRESH_AFTER_MS = 12 * HOUR;
/** Rates fetched longer ago than this are shown as out of date. */
export const RATES_STALE_AFTER_MS = 48 * HOUR;
/** After a failed fetch, automatic retries wait this long. */
export const RATES_RETRY_AFTER_MS = 5 * 60 * 1000;
/**
 * Automatic syncs run every `RATES_RETRY_AFTER_MS`, but a failure is recorded when its request
 * ends (up to the client's 10 s timeout later). Without this slack the next sync would find the
 * failure a few seconds short of 5 minutes old and wait a whole extra interval.
 */
const RETRY_TOLERANCE_MS = 15 * 1000;

export type RateFailure = { at: string; kind: RateFetchErrorKind };

/**
 * What `ensureRates` did: `fresh` (cached rates are recent and complete — nothing fetched),
 * `updated`, `failed`, or `waiting` (a recent failure: automatic retries back off).
 */
export type RefreshOutcome = 'fresh' | 'updated' | 'failed' | 'waiting';

export type ExchangeRateState = {
  status: 'idle' | 'loading' | 'ready';
  cache: RateCache;
  /** The last failed fetch per base, cleared by a successful one. */
  failures: Partial<Record<CurrencyCode, RateFailure>>;
  refreshing: Partial<Record<CurrencyCode, true>>;
  /** Reads the cached rates once. Never fails (an unreadable cache is empty). */
  hydrate(): Promise<void>;
  /**
   * Makes sure there are recent rates from `base` to every one of `quotes`, fetching them when a
   * quote is missing or the cache is due for a refresh. Concurrent calls share one request per
   * base. `force` (the user's Refresh) fetches regardless of age and backoff. Never rejects.
   */
  ensureRates(
    base: CurrencyCode,
    quotes: readonly CurrencyCode[],
    options?: { force?: boolean },
  ): Promise<RefreshOutcome>;
  /** Deletes the cached rates (Clear All). Rejects if storage fails; memory is cleared anyway. */
  clear(): Promise<void>;
};

export type ExchangeRateStore = StoreApi<ExchangeRateState>;

const age = (timestamp: string, now: Date) => now.getTime() - Date.parse(timestamp);

/**
 * Whether a failure still holds automatic retries back. One dated in the future (the device clock
 * was turned back) doesn't: it would otherwise block retries until the clock caught up.
 */
function backingOff(failure: RateFailure | undefined, now: Date): boolean {
  if (!failure) return false;
  const elapsed = age(failure.at, now);
  return elapsed >= 0 && elapsed < RATES_RETRY_AFTER_MS - RETRY_TOLERANCE_MS;
}

/**
 * True when the cached table lacks a quote or is due for its periodic refresh. A table fetched "in
 * the future" (the device clock was set ahead, then corrected) is refreshed too: it would
 * otherwise count as fresh until the clock caught up.
 */
export function needsRefresh(
  cached: CachedRates | undefined,
  quotes: readonly CurrencyCode[],
  now: Date,
): boolean {
  if (!cached) return true;
  if (quotes.some((quote) => rateBetween(cached.table.base, quote, cached.table) === null)) {
    return true;
  }
  const elapsed = age(cached.fetchedAt, now);
  return elapsed < 0 || elapsed >= RATES_REFRESH_AFTER_MS;
}

export function createExchangeRateStore(
  repository: ExchangeRateCacheRepository,
  client: ExchangeRateClient,
  { now = () => new Date() }: { now?: () => Date } = {},
): ExchangeRateStore {
  let hydrating: Promise<void> | null = null;
  const inFlight = new Map<CurrencyCode, Promise<RefreshOutcome>>();
  // Bumped by clear(): requests started before it never write their results back.
  let generation = 0;

  return createStore<ExchangeRateState>()((set, get) => {
    async function fetchAndStore(
      base: CurrencyCode,
      quotes: readonly CurrencyCode[],
    ): Promise<RefreshOutcome> {
      const started = generation;
      set((s) => ({ refreshing: { ...s.refreshing, [base]: true } }));
      try {
        const table: RateTable = await client.fetchLatest(base, quotes);
        if (started !== generation) return 'failed';
        const cache: RateCache = {
          ...get().cache,
          [base]: { table, fetchedAt: now().toISOString() },
        };
        const { [base]: _cleared, ...failures } = get().failures;
        set({ cache, failures });
        try {
          await repository.save(cache);
        } catch (error) {
          // The rates still apply for this session; the next launch fetches them again.
          console.warn('Could not cache exchange rates', error);
        }
        return 'updated';
      } catch (error) {
        if (started !== generation) return 'failed';
        const kind = error instanceof RateFetchError ? error.kind : 'network';
        set((s) => ({ failures: { ...s.failures, [base]: { at: now().toISOString(), kind } } }));
        return 'failed';
      } finally {
        set((s) => {
          const { [base]: _done, ...refreshing } = s.refreshing;
          return { refreshing };
        });
      }
    }

    return {
      status: 'idle',
      cache: {},
      failures: {},
      refreshing: {},

      hydrate() {
        if (!hydrating) {
          set({ status: 'loading' });
          const started = generation;
          hydrating = repository.load().then((cache) => {
            // Cleared meanwhile: what was read is gone. Rates fetched meanwhile are newer: kept.
            const read = started === generation ? cache : {};
            set((s) => ({ cache: { ...read, ...s.cache }, status: 'ready' }));
          });
        }
        return hydrating;
      },

      async ensureRates(base, quotes, { force = false } = {}) {
        const wanted = [...new Set(quotes)].filter((quote) => quote !== base);
        if (wanted.length === 0) return 'fresh';
        await get().hydrate();

        const pending = inFlight.get(base);
        if (pending) {
          await pending;
          // Re-check: the request that just finished may not have covered these quotes.
          if (!force) return get().ensureRates(base, wanted);
        }

        const at = now();
        const { cache, failures } = get();
        if (!force) {
          if (!needsRefresh(cache[base], wanted, at)) return 'fresh';
          if (backingOff(failures[base], at)) return 'waiting';
        }

        const request = fetchAndStore(base, wanted).finally(() => inFlight.delete(base));
        inFlight.set(base, request);
        return request;
      },

      async clear() {
        generation += 1;
        set({ cache: {}, failures: {} });
        await repository.clear();
      },
    };
  });
}

/** The rates to convert into one display currency, and how much to trust them. */
export type RatesView = {
  /** The table to convert with (null: none cached that reaches the display currency). */
  rates: RateTable | null;
  /** When those rates were fetched. */
  fetchedAt: string | null;
  /** Currencies in use that can't be converted with `rates`. */
  missing: CurrencyCode[];
  /** Fetched more than 48 hours ago. */
  stale: boolean;
  /** The last attempt to update them failed (with its reason). */
  failure: RateFailure | null;
  refreshing: boolean;
};

/**
 * Picks the rates for `display`: its own table when cached, otherwise the most recently fetched
 * other one (cross rates still connect every currency it holds).
 */
export function selectRatesView(
  state: Pick<ExchangeRateState, 'cache' | 'failures' | 'refreshing'>,
  display: CurrencyCode,
  quotes: readonly CurrencyCode[],
  at: Date,
): RatesView {
  const own = state.cache[display];
  const fallback = Object.values(state.cache)
    .filter((entry) => entry !== own)
    .sort((a, b) => Date.parse(b.fetchedAt) - Date.parse(a.fetchedAt))[0];
  const chosen = own ?? fallback ?? null;
  const rates = chosen?.table ?? null;
  return {
    rates,
    fetchedAt: chosen?.fetchedAt ?? null,
    missing: quotes.filter(
      (quote) => quote !== display && rateBetween(quote, display, rates) === null,
    ),
    stale: chosen !== null && age(chosen.fetchedAt, at) > RATES_STALE_AFTER_MS,
    failure: state.failures[display] ?? null,
    refreshing: state.refreshing[display] === true,
  };
}
