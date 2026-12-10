import { act, fireEvent, screen } from '@testing-library/react-native';
import { AccessibilityInfo, Platform } from 'react-native';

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
let mockToday = '2026-03-05';
jest.mock('@/lib/hooks/useToday', () => ({ useToday: () => mockToday }));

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

const NAMES: Record<string, string> = { netflix: 'Netflix', spotify: 'Spotify', domain: 'Domain' };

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
    subscriptionName: NAMES[subscriptionId] ?? subscriptionId,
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
    subscriptionName: 'Adobe',
    category: 'productivity',
    attemptedOn: '2026-03-02',
    amount: 167500,
  }),
];

beforeEach(async () => {
  jest.clearAllMocks();
  mockToday = '2026-03-05';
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

    expect(screen.getByRole('button', { name: 'Month', selected: true })).toBeOnTheScreen();
    expect(screen.getByText('Total paid')).toBeOnTheScreen();
    expect(screen.getAllByText('₹119.00')).toHaveLength(3); // total, Music category, payment row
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
      JSON.stringify({ version: 4, subscriptions, payments, removedSubscriptionIds: [] }),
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
    afterEach(async () => {
      await act(() => exchangeRateStore.setState(initialRates, true));
    });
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
        subscriptionName: 'Cloud',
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
      // The payment row: converted amount first, the amount as charged second.
      expect(screen.getAllByText('₹800.00')).toHaveLength(2); // Cloud category + payment row
      expect(screen.getByText('US$10.00 as charged')).toBeOnTheScreen();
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
      // The row keeps its own currency, never the display symbol.
      expect(screen.getByText('US$10.00')).toBeOnTheScreen();
      expect(screen.getByText('Not converted')).toBeOnTheScreen();
    });
  });

  describe('month history', () => {
    const previousButton = () => screen.getByRole('button', { name: /^Previous month/ });
    const nextButton = () => screen.getByRole('button', { name: /^Next month/ });
    // Bar charts are the only views with the image role; they aren't accessibility elements, so
    // role queries skip them.
    const charts = () =>
      screen.container.queryAll((node) => node.props.accessibilityRole === 'image');

    it('opens on the current month, with labelled navigation and no way into the future', async () => {
      setStore({ status: 'ready', subscriptions, payments });
      await renderWithProviders(<InsightsScreen />);

      expect(screen.getByRole('header', { name: 'March 2026' })).toBeOnTheScreen();
      expect(screen.getByText('This month')).toBeOnTheScreen();
      expect(screen.getByLabelText('Previous month, February 2026')).toBeEnabled();
      expect(screen.getByLabelText('Next month, April 2026')).toBeDisabled();
    });

    it('shows no charts in the Month view; 3 and 12 months keep both', async () => {
      setStore({ status: 'ready', subscriptions, payments });
      await renderWithProviders(<InsightsScreen />);

      expect(charts()).toHaveLength(0);
      expect(screen.queryByText('Monthly trend')).toBeNull();
      expect(screen.getByText('Total paid')).toBeOnTheScreen();
      expect(screen.getByText('Spend by category')).toBeOnTheScreen();

      await fireEvent.press(previousButton());
      expect(screen.getByRole('header', { name: 'February 2026' })).toBeOnTheScreen();
      expect(charts()).toHaveLength(0);
      expect(screen.queryByText('Monthly trend')).toBeNull();

      for (const range of ['3 months', '12 months']) {
        await fireEvent.press(screen.getByRole('button', { name: range }));
        expect(charts()).toHaveLength(2);
        expect(screen.getByText('Monthly trend')).toBeOnTheScreen();
      }
    });

    it('keeps counting a subscription removed from the list, under its saved name', async () => {
      const gym = buildSubscription({
        id: 'gym',
        name: 'Gym',
        category: 'health',
        status: 'cancelled',
      });
      const gymPaid = buildPaidPayment({
        id: 'gym-feb',
        subscriptionId: 'gym',
        subscriptionName: 'Gym (old plan)',
        category: 'health',
        dueDate: '2026-02-07',
        paidOn: '2026-02-10',
        amount: 50000,
      });
      // Through the real store and repository: saved, then removed from the list.
      await subscriptionStore.getState().replaceAll({
        subscriptions: [...subscriptions, gym],
        payments: [...payments, gymPaid],
        removedSubscriptionIds: [],
      });
      await subscriptionStore.getState().removeFromList('gym');
      expect(subscriptionStore.getState().subscriptions.map((s) => s.id)).not.toContain('gym');
      await renderWithProviders(<InsightsScreen />);

      await fireEvent.press(previousButton());
      expect(screen.getByRole('header', { name: 'February 2026' })).toBeOnTheScreen();
      expect(screen.getByText('Gym (old plan)')).toBeOnTheScreen();
      expect(screen.getByText('Paid 10 Feb 2026 · Health & Fitness')).toBeOnTheScreen();
      // Listed, but there is no subscription left to open.
      expect(screen.queryByRole('button', { name: /Gym/ })).toBeNull();
      // Netflix ₹649 + Gym ₹500 in the total and the categories.
      expect(screen.getByText('₹1,149.00')).toBeOnTheScreen();
      expect(screen.getByText('Health & Fitness')).toBeOnTheScreen();

      await fireEvent.press(screen.getByRole('button', { name: '3 months' }));
      // ₹1,417 as before, plus the removed subscription's ₹500.
      expect(screen.getByText('₹1,917.00')).toBeOnTheScreen();
    });

    it('lists the month’s payments and keeps failed attempts apart from the total', async () => {
      setStore({ status: 'ready', subscriptions, payments });
      await renderWithProviders(<InsightsScreen />);

      expect(screen.getByText('Spotify')).toBeOnTheScreen();
      expect(screen.getByText('Paid 1 Mar 2026 · Music')).toBeOnTheScreen();
      expect(screen.getByText('Failed attempts')).toBeOnTheScreen();
      expect(screen.getByText('Adobe')).toBeOnTheScreen();
      expect(screen.getByText('Failed attempt 2 Mar 2026 · Productivity')).toBeOnTheScreen();
      expect(screen.getByText('₹1,675.00 · Not counted in spending')).toBeOnTheScreen();
      // The total is Spotify's ₹119 alone.
      expect(screen.getByText('Successful payments, 1 Mar 2026 – 5 Mar 2026')).toBeOnTheScreen();
      expect(screen.getAllByText('₹119.00')).toHaveLength(3);
    });

    it('steps back to a whole past month grouped by payment date, and forward again', async () => {
      setStore({ status: 'ready', subscriptions, payments });
      await renderWithProviders(<InsightsScreen />);

      await fireEvent.press(previousButton());
      expect(screen.getByRole('header', { name: 'February 2026' })).toBeOnTheScreen();
      expect(screen.queryByText('This month')).toBeNull();
      expect(screen.getByText('Successful payments, 1 Feb 2026 – 28 Feb 2026')).toBeOnTheScreen();
      // Due 7 Feb, paid 4 Feb: listed by the payment date.
      expect(screen.getByText('Paid 4 Feb 2026 · Entertainment')).toBeOnTheScreen();
      expect(screen.getByText('vs ₹649.00 paid 1 Jan 2026 – 31 Jan 2026')).toBeOnTheScreen();
      expect(screen.getByLabelText('No change from the previous month')).toBeOnTheScreen();
      // Expected renewals belong to the current month only.
      expect(screen.queryByText(/still expected/)).toBeNull();
      expect(screen.queryByText('Failed attempts')).toBeNull();

      expect(nextButton()).toBeEnabled();
      await fireEvent.press(nextButton());
      expect(screen.getByRole('header', { name: 'March 2026' })).toBeOnTheScreen();
      expect(nextButton()).toBeDisabled();
    });

    it('goes back no further than the month of the earliest payment', async () => {
      setStore({ status: 'ready', subscriptions, payments });
      await renderWithProviders(<InsightsScreen />);

      await fireEvent.press(previousButton());
      await fireEvent.press(previousButton());
      await fireEvent.press(previousButton());
      expect(screen.getByRole('header', { name: 'December 2025' })).toBeOnTheScreen();
      expect(screen.getByText('Paid 20 Dec 2025 · Utilities')).toBeOnTheScreen();
      // Disabled, and labelled for why rather than with a month that can't be opened.
      expect(screen.getByLabelText('No earlier payments')).toBeDisabled();
      expect(screen.queryByLabelText(/^Previous month/)).toBeNull();
    });

    it('announces each month change on iOS once, never on first show', async () => {
      const announce = jest
        .spyOn(AccessibilityInfo, 'announceForAccessibility')
        .mockImplementation(() => undefined);
      setStore({ status: 'ready', subscriptions, payments });
      await renderWithProviders(<InsightsScreen />);
      expect(announce).not.toHaveBeenCalled();

      await fireEvent.press(previousButton());
      expect(announce).toHaveBeenCalledTimes(1);
      expect(announce).toHaveBeenLastCalledWith('February 2026');

      // Unrelated re-renders and returning to the range (a fresh mount) announce nothing.
      await act(() => subscriptionStore.setState({ payments: [...payments] }));
      await fireEvent.press(screen.getByRole('button', { name: '3 months' }));
      await fireEvent.press(screen.getByRole('button', { name: 'Month' }));
      expect(announce).toHaveBeenCalledTimes(1);

      await fireEvent.press(nextButton());
      expect(announce).toHaveBeenCalledTimes(2);
      expect(announce).toHaveBeenLastCalledWith('March 2026');
      announce.mockRestore();
    });

    it('leaves Android announcements to the title’s live region', async () => {
      const announce = jest
        .spyOn(AccessibilityInfo, 'announceForAccessibility')
        .mockImplementation(() => undefined);
      const os = jest.replaceProperty(Platform, 'OS', 'android');
      setStore({ status: 'ready', subscriptions, payments });
      await renderWithProviders(<InsightsScreen />);

      await fireEvent.press(previousButton());
      expect(screen.getByRole('header', { name: 'February 2026' })).toBeOnTheScreen();
      expect(announce).not.toHaveBeenCalled();
      os.restore();
      announce.mockRestore();
    });

    it('shows a calm empty state for a month without payments', async () => {
      const withGap = payments.filter((p) => !p.id.startsWith('netflix-2026-02'));
      setStore({ status: 'ready', subscriptions, payments: withGap });
      await renderWithProviders(<InsightsScreen />);

      await fireEvent.press(previousButton());
      expect(screen.getByRole('header', { name: 'February 2026' })).toBeOnTheScreen();
      expect(screen.getByText('No payments recorded in February 2026.')).toBeOnTheScreen();
      expect(screen.getByText('No payments in this period.')).toBeOnTheScreen();
      expect(screen.getByText('₹0.00')).toBeOnTheScreen();
    });

    it('opens a payment’s subscription only while it still exists', async () => {
      const orphan = buildPaidPayment({
        id: 'old',
        subscriptionId: 'gone',
        subscriptionName: 'Old Service',
        category: 'cloud',
        paidOn: '2026-03-03',
        amount: 5000,
      });
      setStore({ status: 'ready', subscriptions, payments: [...payments, orphan] });
      await renderWithProviders(<InsightsScreen />);

      await fireEvent.press(screen.getByRole('button', { name: /Spotify/ }));
      expect(mockRouter.push).toHaveBeenCalledWith({
        pathname: '/subscription/[id]',
        params: { id: 'spotify' },
      });
      // Still listed, but not a link.
      expect(screen.getByText('Old Service')).toBeOnTheScreen();
      expect(screen.queryByRole('button', { name: /Old Service/ })).toBeNull();
    });

    it('keeps the saved name and category, and cancelled subscriptions’ payments', async () => {
      const changed = subscriptions.map((sub) =>
        sub.id === 'spotify'
          ? {
              ...sub,
              name: 'Spotify Family',
              category: 'other' as const,
              status: 'cancelled' as const,
            }
          : sub,
      );
      setStore({ status: 'ready', subscriptions: changed, payments });
      await renderWithProviders(<InsightsScreen />);

      expect(screen.getByText('Spotify')).toBeOnTheScreen();
      expect(screen.getByText('Paid 1 Mar 2026 · Music')).toBeOnTheScreen();
      expect(screen.queryByText('Spotify Family')).toBeNull();
      // The cancelled Adobe's failed attempt and Spotify's payment both still open their subscription.
      expect(screen.getByRole('button', { name: /Adobe/ })).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: /Spotify/ })).toBeOnTheScreen();
    });

    it('keeps the chosen month while switching ranges; 3 and 12 months are unchanged', async () => {
      setStore({ status: 'ready', subscriptions, payments });
      await renderWithProviders(<InsightsScreen />);
      await fireEvent.press(previousButton());

      await fireEvent.press(screen.getByRole('button', { name: '3 months' }));
      expect(screen.queryByRole('header', { name: 'February 2026' })).toBeNull();
      expect(screen.getByText('₹1,417.00')).toBeOnTheScreen();
      expect(screen.queryByText('Payments')).toBeNull();

      await fireEvent.press(screen.getByRole('button', { name: 'Month' }));
      expect(screen.getByRole('header', { name: 'February 2026' })).toBeOnTheScreen();
    });

    it('follows the current month across midnight, but keeps a chosen month', async () => {
      setStore({ status: 'ready', subscriptions, payments });
      await renderWithProviders(<InsightsScreen />);
      expect(screen.getByRole('header', { name: 'March 2026' })).toBeOnTheScreen();

      mockToday = '2026-04-01';
      await act(() => subscriptionStore.setState({ payments: [...payments] }));
      expect(screen.getByRole('header', { name: 'April 2026' })).toBeOnTheScreen();

      await fireEvent.press(previousButton());
      await fireEvent.press(previousButton());
      expect(screen.getByRole('header', { name: 'February 2026' })).toBeOnTheScreen();
      mockToday = '2026-05-01';
      await act(() => subscriptionStore.setState({ payments: [...payments] }));
      expect(screen.getByRole('header', { name: 'February 2026' })).toBeOnTheScreen();
    });
  });
});
