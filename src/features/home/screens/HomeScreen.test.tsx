import { fireEvent, screen } from '@testing-library/react-native';

import { exchangeRateStore } from '@/store/useExchangeRateStore';
import { subscriptionStore } from '@/store/useSubscriptionStore';
import { buildFailedPayment, buildPaidPayment } from '@/test/paymentFixtures';
import { renderWithProviders } from '@/test/render';
import { buildSubscription } from '@/test/subscriptionFixtures';

import { HomeScreen } from './HomeScreen';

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
const spotify = buildSubscription({
  id: 'spotify',
  name: 'Spotify',
  amount: 11900,
  category: 'music',
  anchorDate: '2026-03-01',
  paymentsTrackedFrom: '2026-03-01',
});
const domain = buildSubscription({
  id: 'domain',
  name: 'Domain',
  amount: 120000,
  billingCycle: 'yearly',
  category: 'utilities',
  anchorDate: '2025-12-20',
  paymentsTrackedFrom: '2025-12-20',
});
const adobe = buildSubscription({
  id: 'adobe',
  name: 'Adobe',
  amount: 167500,
  anchorDate: '2026-01-06',
  status: 'cancelled',
});
const subscriptions = [netflix, spotify, domain, adobe];

const paid = (subscriptionId: string, dueDate: string, paidOn: string, amount: number) =>
  buildPaidPayment({ id: `${subscriptionId}-${dueDate}`, subscriptionId, dueDate, paidOn, amount });

const payments = [
  paid('netflix', '2026-01-07', '2026-01-07', 64900),
  paid('netflix', '2026-02-07', '2026-02-04', 64900), // paid early, inside 1–5 Feb
  paid('spotify', '2026-03-01', '2026-03-01', 11900),
  paid('domain', '2025-12-20', '2025-12-20', 120000),
  buildFailedPayment({
    id: 'f',
    subscriptionId: 'adobe',
    attemptedOn: '2026-03-02',
    amount: 167500,
  }),
];

beforeEach(() => {
  jest.clearAllMocks();
  setStore({});
});

describe('HomeScreen', () => {
  it('shows a loading state while subscriptions load', async () => {
    setStore({ status: 'loading' });
    await renderWithProviders(<HomeScreen />);
    expect(screen.getByText('Loading your dashboard…')).toBeOnTheScreen();
  });

  it('shows an error state with a retry that reloads', async () => {
    const hydrate = jest.fn().mockResolvedValue(undefined);
    setStore({ status: 'error', error: 'Disk unavailable', hydrate });
    await renderWithProviders(<HomeScreen />);

    expect(screen.getByText('Disk unavailable')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(hydrate).toHaveBeenCalled();
  });

  it('shows an empty state that leads to the add screen', async () => {
    setStore({ status: 'ready' });
    await renderWithProviders(<HomeScreen />);

    expect(screen.getByText('Nothing to track yet')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Add subscription' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/subscription/new');
  });

  it('summarises normalised spend from active subscriptions', async () => {
    setStore({ status: 'ready', subscriptions, payments });
    await renderWithProviders(<HomeScreen />);

    // 649 + 119 + 1,200 / 12 a month. Adobe is cancelled.
    expect(screen.getAllByText('₹868.00')).toHaveLength(2); // summary + stat card
    expect(screen.getByText('₹10,416.00 a year, averaged across billing cycles')).toBeOnTheScreen();
    expect(screen.getByText('3')).toBeOnTheScreen();
  });

  it('compares successful payments this month to date with the same days last month', async () => {
    setStore({ status: 'ready', subscriptions, payments });
    await renderWithProviders(<HomeScreen />);

    expect(screen.getByText('Paid in Mar so far')).toBeOnTheScreen();
    // Spotify's ₹119 — Adobe's failed ₹1,675 attempt never counts.
    expect(screen.getAllByText('₹119.00').length).toBeGreaterThan(0);
    expect(screen.queryByText('₹1,794.00')).toBeNull();
    expect(screen.getByLabelText('Down 82% from the same days last month')).toBeOnTheScreen();
    expect(
      screen.getByText('Successful payments vs ₹649.00 paid 1 Feb 2026 – 5 Feb 2026'),
    ).toBeOnTheScreen();
  });

  it('hides the badge when nothing was paid in the comparison span', async () => {
    setStore({ status: 'ready', subscriptions: [spotify], payments: [] });
    await renderWithProviders(<HomeScreen />);

    expect(
      screen.getByText('No payments 1 Feb 2026 – 5 Feb 2026 to compare with'),
    ).toBeOnTheScreen();
    expect(screen.queryByLabelText(/same days last month/)).toBeNull();
  });

  it('lists each next unpaid renewal soonest first and navigates', async () => {
    setStore({ status: 'ready', subscriptions, payments });
    await renderWithProviders(<HomeScreen />);

    expect(screen.getByText('Renews in 2 days')).toBeOnTheScreen(); // Netflix, 7 Mar
    expect(screen.getByText('Renews in 27 days')).toBeOnTheScreen(); // Spotify, 1 Apr (Mar is paid)
    expect(screen.queryByText('Domain')).toBeNull(); // December: outside 30 days
    expect(screen.queryByText('Adobe')).toBeNull();
    const names = screen.getAllByText(/^(Netflix|Spotify)$/).map((node) => node.props.children);
    expect(names).toEqual(['Netflix', 'Spotify']);

    await fireEvent.press(screen.getByText('Netflix'));
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: '/subscription/[id]',
      params: { id: 'netflix' },
    });

    await fireEvent.press(screen.getByRole('button', { name: 'See all' }));
    expect(mockRouter.navigate).toHaveBeenCalledWith('/subscriptions');
  });

  it('shows one overdue entry per unpaid subscription, not a backlog', async () => {
    setStore({ status: 'ready', subscriptions: [netflix], payments: [] });
    await renderWithProviders(<HomeScreen />);

    expect(screen.getByText('Overdue since 7 Jan 2026')).toBeOnTheScreen();
    expect(screen.getAllByText('Netflix')).toHaveLength(1);
  });

  describe('with subscriptions in another currency', () => {
    const cloud = buildSubscription({
      id: 'cloud',
      name: 'Cloud',
      currency: 'USD',
      amount: 1000,
      anchorDate: '2026-03-10',
      paymentsTrackedFrom: '2026-03-10',
    });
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

    it('converts them into the display currency and says which rates were used', async () => {
      withRates();
      setStore({ status: 'ready', subscriptions: [netflix, cloud], payments: [] });
      await renderWithProviders(<HomeScreen />);

      // ₹649 + US$10.00 at 0.0125 (₹800).
      expect(screen.getAllByText('₹1,449.00')).toHaveLength(2);
      expect(screen.getByText('Converted at rates from 4 Mar 2026')).toBeOnTheScreen();
      expect(screen.getByText('₹800.00')).toBeOnTheScreen();
      expect(screen.getByText('Renews in 5 days · US$10.00')).toBeOnTheScreen();
    });

    it('never shows an unconverted amount as rupees: it is listed as excluded', async () => {
      setStore({ status: 'ready', subscriptions: [netflix, cloud], payments: [] });
      await renderWithProviders(<HomeScreen />);

      expect(screen.getAllByText('₹649.00').length).toBeGreaterThan(0);
      expect(screen.getByText('Excludes US$10.00 — no exchange rate yet')).toBeOnTheScreen();
      expect(screen.getByText('No exchange rates yet')).toBeOnTheScreen();
      expect(screen.getByText('US$10.00')).toBeOnTheScreen();
      expect(screen.getByText('Renews in 5 days · not converted')).toBeOnTheScreen();
      expect(screen.queryByText('₹10.00')).toBeNull();
    });

    it('shows nothing about rates when every amount is in the display currency', async () => {
      setStore({ status: 'ready', subscriptions, payments });
      await renderWithProviders(<HomeScreen />);
      expect(screen.queryByText(/exchange rate|Converted at rates/)).toBeNull();
    });
  });
});
