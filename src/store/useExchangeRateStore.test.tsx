import { act, renderHook } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';

import { DEFAULT_SETTINGS } from '@/config/app.config';
import { buildPaidPayment } from '@/test/paymentFixtures';
import { buildSubscription } from '@/test/subscriptionFixtures';

import { exchangeRateStore, useConversion, useExchangeRateSync } from './useExchangeRateStore';
import { settingsStore } from './useSettingsStore';
import { subscriptionStore } from './useSubscriptionStore';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const initialSubscriptions = subscriptionStore.getState();
const initialSettings = settingsStore.getState();
const initialRates = exchangeRateStore.getState();
const ensureRates = jest.fn();

const netflix = buildSubscription({ id: 'n', name: 'Netflix' });
const cloud = buildSubscription({ id: 'c', name: 'Cloud', currency: 'USD' });
const euroPayment = buildPaidPayment({ id: 'p', subscriptionId: 'n', currency: 'EUR' });

let foreground: ((state: AppStateStatus) => void) | undefined;

beforeEach(() => {
  jest.useFakeTimers();
  ensureRates.mockReset().mockResolvedValue('updated');
  subscriptionStore.setState({
    ...initialSubscriptions,
    status: 'ready',
    subscriptions: [netflix],
    payments: [],
  });
  settingsStore.setState({
    ...initialSettings,
    status: 'ready',
    settings: { ...DEFAULT_SETTINGS },
  });
  exchangeRateStore.setState({ ...initialRates, ensureRates });
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    foreground = listener;
    return { remove: jest.fn() };
  });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  exchangeRateStore.setState(initialRates, true);
});

describe('useExchangeRateSync', () => {
  it('makes no requests while every amount is in the display currency', async () => {
    await renderHook(() => useExchangeRateSync());
    await act(async () => foreground?.('active'));
    expect(ensureRates).not.toHaveBeenCalled();
  });

  it('waits for data and settings before asking for rates', async () => {
    subscriptionStore.setState({ status: 'loading', subscriptions: [netflix, cloud] });
    settingsStore.setState({ status: 'loading' });
    await renderHook(() => useExchangeRateSync());
    expect(ensureRates).not.toHaveBeenCalled();

    await act(async () => subscriptionStore.setState({ status: 'ready' }));
    expect(ensureRates).not.toHaveBeenCalled();
    await act(async () => settingsStore.setState({ status: 'ready' }));
    expect(ensureRates).toHaveBeenCalledWith('INR', ['USD']);
  });

  it('asks for the display currency’s rates to every other currency in use', async () => {
    subscriptionStore.setState({ subscriptions: [netflix, cloud], payments: [euroPayment] });
    await renderHook(() => useExchangeRateSync());
    expect(ensureRates).toHaveBeenCalledWith('INR', ['USD', 'EUR']);
  });

  it('asks again when the display currency changes or a currency appears', async () => {
    subscriptionStore.setState({ subscriptions: [netflix, cloud] });
    await renderHook(() => useExchangeRateSync());
    await act(async () =>
      settingsStore.setState({ settings: { ...DEFAULT_SETTINGS, currency: 'USD' } }),
    );
    expect(ensureRates).toHaveBeenLastCalledWith('USD', ['INR']);

    await act(async () => subscriptionStore.setState({ payments: [euroPayment] }));
    expect(ensureRates).toHaveBeenLastCalledWith('USD', ['INR', 'EUR']);
  });

  it('checks again on returning to the foreground and every 5 minutes', async () => {
    subscriptionStore.setState({ subscriptions: [cloud] });
    await renderHook(() => useExchangeRateSync());
    expect(ensureRates).toHaveBeenCalledTimes(1);

    await act(async () => foreground?.('active'));
    expect(ensureRates).toHaveBeenCalledTimes(2);
    await act(async () => jest.advanceTimersByTime(5 * 60 * 1000));
    expect(ensureRates).toHaveBeenCalledTimes(3);
  });
});

describe('useConversion', () => {
  it('converts into the display currency with the cached rates', async () => {
    subscriptionStore.setState({ subscriptions: [netflix, cloud] });
    exchangeRateStore.setState({
      cache: {
        INR: {
          table: { base: 'INR', observedOn: '2026-03-04', rates: { USD: 0.0125 } },
          fetchedAt: new Date().toISOString(),
        },
      },
    });
    const { result } = await renderHook(() => useConversion());
    expect(result.current.foreign).toEqual(['USD']);
    expect(result.current.conversion).toEqual({
      to: 'INR',
      rates: { base: 'INR', observedOn: '2026-03-04', rates: { USD: 0.0125 } },
    });
    expect(result.current.view.missing).toEqual([]);
  });
});
