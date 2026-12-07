import { act, fireEvent, screen } from '@testing-library/react-native';

import { asyncKeyValueStorage } from '@/data/storage/asyncKeyValueStorage';
import { SUBSCRIPTIONS_STORAGE_KEY } from '@/data/subscriptions/subscriptionRepository';
import { exchangeRateStore } from '@/store/useExchangeRateStore';
import { subscriptionStore } from '@/store/useSubscriptionStore';
import { buildFailedPayment, buildPaidPayment } from '@/test/paymentFixtures';
import { renderWithProviders } from '@/test/render';
import { buildSubscription } from '@/test/subscriptionFixtures';

import { InsightsScreen } from './InsightsScreen';

const mockRouter = { push: jest.fn(), navigate: jest.fn(), back: jest.fn() };

jest.mock('expo-router', () => ({ useRouter: () => mockRouter }));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/lib/hooks/useToday', () => ({ useToday: () => '2026-03-05' }));

const initialState = subscriptionStore.getState();

function setStore(partial: Partial<typeof initialState>) {
  subscriptionStore.setState({ ...initialState, ...partial });
}

// Today is 5 Mar 2026.
const netflix = buildSubscription({ id: 'netflix', name: 'Netflix', amount: 64900 }); // 7th
const subscriptions = [
  netflix,
  buildSubscription({
    id: 'spotify',
    name: 'Spotify',
    amount: 11900,
    category: 'music',
    anchorDate: '2026-03-01',
    paymentsTrackedFrom: '2026-03-01',
  }),
  buildSubscription({
    id: 'domain',
    name: 'Domain',
    amount: 120000,
    billingCycle: 'yearly',
    category: 'utilities',
    anchorDate: '2025-12-20',
    paymentsTrackedFrom: '2025-12-20',
  }),
  buildSubscription({
    id: 'adobe',
    name: 'Adobe',
    amount: 167500,
    category: 'productivity',
    status: 'cancelled',
  }),
];

const paid = (
  subscriptionId: string,
  dueDate: string,
  paidOn: string,
  amount: number,
  category: 'entertainment' | 'music' | 'utilities' = 'entertainment',
) =>
  buildPaidPayment({
    id: `${subscriptionId}-${dueDate}`,
    subscriptionId,
    dueDate,
    paidOn,
    amount,
    category,
  });

const payments = [
  paid('netflix', '2026-01-07', '2026-01-07', 64900),
  paid('netflix', '2026-02-07', '2026-02-04', 64900),
  paid('spotify', '2026-03-01', '2026-03-01', 11900, 'music'),
  paid('domain', '2025-12-20', '2025-12-20', 120000, 'utilities'),
  buildFailedPayment({
    id: 'f',
    subscriptionId: 'adobe',
    category: 'productivity',
    attemptedOn: '2026-03-02',
    amount: 167500,
  }),
];

beforeEach(async () => {
  jest.clearAllMocks();
  setStore({});
  await asyncKeyValueStorage.removeItem(SUBSCRIPTIONS_STORAGE_KEY);
});

describe('InsightsScreen', () => {
  it('shows a loading state while subscriptions load', async () => {
    setStore({ status: 'loading' });
    await renderWithProviders(<InsightsScreen />);
    expect(screen.getByText('Loading insights…')).toBeOnTheScreen();
  });

  it('shows an error state with a retry that reloads', async () => {
    const hydrate = jest.fn().mockResolvedValue(undefined);
    setStore({ status: 'error', error: 'Disk unavailable', hydrate });
    await renderWithProviders(<InsightsScreen />);

    expect(screen.getByText('Disk unavailable')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(hydrate).toHaveBeenCalled();
  });

  it('shows an empty state that leads to the add screen', async () => {
    setStore({ status: 'ready' });
    await renderWithProviders(<InsightsScreen />);

    expect(screen.getByText('No insights yet')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Add subscription' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/subscription/new');
  });

  it('defaults to this month to date: successful payments, comparison and categories', async () => {
    setStore({ status: 'ready', subscriptions, payments });
    await renderWithProviders(<InsightsScreen />);

    expect(screen.getByRole('button', { name: 'This month', selected: true })).toBeOnTheScreen();
    expect(screen.getByText('Total paid')).toBeOnTheScreen();
    expect(screen.getAllByText('₹119.00')).toHaveLength(2); // total + Music category
    expect(screen.getByText('Successful payments, 1 Mar 2026 – 5 Mar 2026')).toBeOnTheScreen();
    expect(screen.getByText('vs ₹649.00 paid 1 Feb 2026 – 5 Feb 2026')).toBeOnTheScreen();
    expect(screen.getByLabelText('Down 82% from the same days last month')).toBeOnTheScreen();

    expect(screen.getByText('Music')).toBeOnTheScreen();
    expect(screen.getByText('100%')).toBeOnTheScreen();
    // The failed Adobe attempt never counts.
    expect(screen.queryByText('Productivity')).toBeNull();
  });

  it('keeps expected renewals apart from what was paid', async () => {
    setStore({ status: 'ready', subscriptions, payments });
    await renderWithProviders(<InsightsScreen />);
    // Netflix's 7 Mar renewal is expected; Spotify is paid until 1 Apr.
    expect(screen.getByText('₹649.00 still expected by 31 Mar 2026')).toBeOnTheScreen();
  });

  it('updates totals, comparison and categories when the range changes', async () => {
    setStore({ status: 'ready', subscriptions, payments });
    await renderWithProviders(<InsightsScreen />);

    await fireEvent.press(screen.getByRole('button', { name: '3 months' }));
    expect(screen.getByText('₹1,417.00')).toBeOnTheScreen();
    expect(
      screen.getByText('No payments 1 Oct 2025 – 5 Dec 2025 to compare with'),
    ).toBeOnTheScreen();
    expect(screen.queryByLabelText(/months earlier/)).toBeNull();
    expect(screen.getByText('Entertainment')).toBeOnTheScreen();
    expect(screen.queryByText('Utilities')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: '12 months' }));
    expect(screen.getByRole('button', { name: '12 months', selected: true })).toBeOnTheScreen();
    expect(screen.getByText('₹2,617.00')).toBeOnTheScreen();
    expect(screen.getByText('Successful payments, 1 Apr 2025 – 5 Mar 2026')).toBeOnTheScreen();
    expect(screen.getByText('Utilities')).toBeOnTheScreen();
  });

  it('shows overdue renewals and a calm message when nothing was paid', async () => {
    setStore({ status: 'ready', subscriptions: [netflix], payments: [] });
    await renderWithProviders(<InsightsScreen />);

    expect(screen.getByText('₹0.00')).toBeOnTheScreen();
    expect(screen.getByText('No payments in this period.')).toBeOnTheScreen();
    expect(screen.getByText('₹649.00 still expected by 31 Mar 2026 · 1 overdue')).toBeOnTheScreen();
    expect(screen.queryByText(/NaN/)).toBeNull();
  });

  it("drops a deleted subscription's payments from totals and categories right away", async () => {
    // Through the real store and repository (device storage mocked), as in the app.
    await asyncKeyValueStorage.setItem(
      SUBSCRIPTIONS_STORAGE_KEY,
      JSON.stringify({ version: 3, subscriptions, payments }),
    );
    await subscriptionStore.getState().hydrate();
    await renderWithProviders(<InsightsScreen />);
    await fireEvent.press(screen.getByRole('button', { name: '12 months' }));
    expect(screen.getByText('₹2,617.00')).toBeOnTheScreen();
    expect(screen.getByText('Entertainment')).toBeOnTheScreen();

    await act(() => subscriptionStore.getState().removeSubscription('netflix'));

    // Netflix's ₹1,298 is gone; Spotify's and Domain's payments are untouched.
    expect(screen.getByText('₹1,319.00')).toBeOnTheScreen();
    expect(screen.queryByText('Entertainment')).toBeNull();
    expect(screen.getByText('Music')).toBeOnTheScreen();
    expect(screen.getByText('Utilities')).toBeOnTheScreen();
  });

  it('keeps a cancelled subscription’s payments in the totals', async () => {
    const cancelled = subscriptions.map((sub) =>
      sub.id === 'netflix' ? { ...sub, status: 'cancelled' as const } : sub,
    );
    setStore({ status: 'ready', subscriptions: cancelled, payments });
    await renderWithProviders(<InsightsScreen />);
    await fireEvent.press(screen.getByRole('button', { name: '12 months' }));
    expect(screen.getByText('₹2,617.00')).toBeOnTheScreen();
    expect(screen.getByText('Entertainment')).toBeOnTheScreen();
  });

  describe('with payments in another currency', () => {
    const initialRates = exchangeRateStore.getState();
    const withRates = () =>
      exchangeRateStore.setState({
        cache: {
          INR: {
            table: { base: 'INR', observedOn: '2026-03-04', rates: { USD: 0.0125 } },
            fetchedAt: new Date().toISOString(),
          },
        },
      });
    afterEach(() => exchangeRateStore.setState(initialRates, true));
    const cloud = buildSubscription({ id: 'cloud', name: 'Cloud', currency: 'USD', amount: 1000 });
    const mixed = [
      buildPaidPayment({
        id: 'n-mar',
        subscriptionId: 'netflix',
        paidOn: '2026-03-02',
        amount: 64900,
      }),
      buildPaidPayment({
        id: 'c-mar',
        subscriptionId: 'cloud',
        currency: 'USD',
        category: 'cloud',
        paidOn: '2026-03-03',
        amount: 1000,
      }),
      buildPaidPayment({
        id: 'n-feb',
        subscriptionId: 'netflix',
        paidOn: '2026-02-02',
        amount: 64900,
      }),
    ];

    it('converts past payments at the latest rates and shows their date', async () => {
      withRates();
      setStore({ status: 'ready', subscriptions: [netflix, cloud], payments: mixed });
      await renderWithProviders(<InsightsScreen />);
      expect(screen.getByText('₹1,449.00')).toBeOnTheScreen();
      expect(screen.getByText('Converted at rates from 4 Mar 2026')).toBeOnTheScreen();
      expect(screen.getByLabelText(/Up 123%/)).toBeOnTheScreen();
    });

    it('shows a partial total with the excluded amount, and no change or shares', async () => {
      setStore({ status: 'ready', subscriptions: [netflix, cloud], payments: mixed });
      await renderWithProviders(<InsightsScreen />);
      expect(screen.getAllByText('₹649.00').length).toBeGreaterThan(0);
      expect(
        screen.getAllByText('Excludes US$10.00 — no exchange rate yet').length,
      ).toBeGreaterThan(0);
      expect(screen.queryByLabelText(/from the same days last month/)).toBeNull();
      expect(screen.queryByText(/%$/)).toBeNull();
      expect(screen.getByText('No exchange rates yet')).toBeOnTheScreen();
    });
  });
});
