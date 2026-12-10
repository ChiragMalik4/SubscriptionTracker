import { useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { useStore } from 'zustand';

import { createExchangeRateCacheRepository } from '@/data/exchangeRates/exchangeRateCache';
import { createFrankfurterClient } from '@/data/exchangeRates/frankfurterClient';
import { asyncKeyValueStorage } from '@/data/storage/asyncKeyValueStorage';
import { type Conversion } from '@/domain/money/exchange';
import { type CurrencyCode, SUPPORTED_CURRENCIES } from '@/domain/money/money';

import {
  createExchangeRateStore,
  type ExchangeRateState,
  RATES_RETRY_AFTER_MS,
  RATES_STALE_AFTER_MS,
  type RatesView,
  selectRatesView,
} from './exchangeRateStore';
import { useCurrency, useSettingsStore } from './useSettingsStore';
import { useSubscriptionStore } from './useSubscriptionStore';

/** The app's exchange rates: cached on the device, fetched from Frankfurter when needed. */
export const exchangeRateStore = createExchangeRateStore(
  createExchangeRateCacheRepository(asyncKeyValueStorage),
  createFrankfurterClient(),
);

export function useExchangeRateStore<T>(selector: (state: ExchangeRateState) => T): T {
  return useStore(exchangeRateStore, selector);
}

/** Every currency a loaded subscription or payment is in, as a stable comma-joined key. */
function useCurrenciesInUseKey(): string {
  return useSubscriptionStore((s) => {
    const used = new Set<CurrencyCode>();
    for (const subscription of s.subscriptions) used.add(subscription.currency);
    for (const payment of s.payments) used.add(payment.currency);
    return SUPPORTED_CURRENCIES.filter((currency) => used.has(currency)).join(',');
  });
}

const parseKey = (key: string) => (key ? (key.split(',') as CurrencyCode[]) : []);

/** Currencies in use other than the display currency: the ones that need a rate. */
export function useForeignCurrencies(): CurrencyCode[] {
  const display = useCurrency();
  const key = useCurrenciesInUseKey();
  return useMemo(() => parseKey(key).filter((currency) => currency !== display), [key, display]);
}

/**
 * Keeps the rates the app needs (display currency → every other currency in use) cached and
 * recent (call from the root layout). Runs once data and settings are loaded, when the display
 * currency or the currencies in use change, when the app returns to the foreground and every few
 * minutes while it is open; `ensureRates` decides whether anything is actually fetched, so with
 * a single currency the app makes no requests at all.
 */
export function useExchangeRateSync(): void {
  const display = useCurrency();
  const foreign = useForeignCurrencies();
  const dataReady = useSubscriptionStore((s) => s.status === 'ready');
  const settingsRead = useSettingsStore((s) => s.status === 'ready' || s.status === 'error');
  const ready = dataReady && settingsRead && foreign.length > 0;

  useEffect(() => {
    if (!ready) return;
    const sync = () => void exchangeRateStore.getState().ensureRates(display, foreign);
    sync();
    const timer = setInterval(sync, RATES_RETRY_AFTER_MS);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') sync();
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [ready, display, foreign]);
}

/** Fetches the rates now, whatever their age (Settings → Refresh rates). */
export function refreshRates(display: CurrencyCode, foreign: readonly CurrencyCode[]) {
  return exchangeRateStore.getState().ensureRates(display, foreign, { force: true });
}

export type ConversionInfo = {
  conversion: Conversion;
  view: RatesView;
  /** Currencies in use other than the display currency (empty: nothing is ever converted). */
  foreign: CurrencyCode[];
};

/**
 * How to show amounts in the display currency right now, and the state of the rates behind it.
 * `view.stale` turns true once the rates pass 48 hours even when nothing else changes (screens stay
 * mounted for days): a timer fires at that moment, and returning to the foreground re-checks it
 * (timers don't run while the app is suspended). That update leaves `conversion` unchanged, so
 * converted totals aren't recomputed.
 */
export function useConversion(): ConversionInfo {
  const display = useCurrency();
  const foreign = useForeignCurrencies();
  const cache = useExchangeRateStore((s) => s.cache);
  const failures = useExchangeRateStore((s) => s.failures);
  const refreshing = useExchangeRateStore((s) => s.refreshing);
  // The `fetchedAt` of rates the timer has seen go stale since the view was last computed.
  const [staleSeen, setStaleSeen] = useState<string | null>(null);

  const computed = useMemo(
    () => selectRatesView({ cache, failures, refreshing }, display, foreign, new Date()),
    [cache, failures, refreshing, display, foreign],
  );
  const { fetchedAt } = computed;
  const stale = computed.stale || (fetchedAt !== null && staleSeen === fetchedAt);
  const view = useMemo(
    () => (stale === computed.stale ? computed : { ...computed, stale }),
    [computed, stale],
  );

  useEffect(() => {
    if (fetchedAt === null || stale) return;
    const staleAt = Date.parse(fetchedAt) + RATES_STALE_AFTER_MS;
    const recheck = () => {
      if (Date.now() > staleAt) setStaleSeen(fetchedAt);
    };
    // A delay beyond what timers support fires at once; `recheck` then does nothing.
    const timer = setTimeout(recheck, staleAt - Date.now() + 1);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') recheck();
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [fetchedAt, stale]);

  const rates = view.rates;
  const conversion = useMemo(() => ({ to: display, rates }), [display, rates]);
  return useMemo(() => ({ conversion, view, foreign }), [conversion, view, foreign]);
}
