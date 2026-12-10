import { act, fireEvent, screen } from '@testing-library/react-native';

import { exchangeRateStore } from '@/store/useExchangeRateStore';
import { subscriptionStore } from '@/store/useSubscriptionStore';
import { renderWithProviders } from '@/test/render';
import { buildPaidPayment } from '@/test/paymentFixtures';
import { buildSubscription, buildSubscriptionInput } from '@/test/subscriptionFixtures';

import { SubscriptionsScreen } from './SubscriptionsScreen';

const mockRouter = { push: jest.fn(), back: jest.fn() };

jest.mock('expo-router', () => ({ useRouter: () => mockRouter }));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/lib/hooks/useToday', () => ({ useToday: () => '2026-03-05' }));

const initialState = subscriptionStore.getState();

function setStore(partial: Partial<typeof initialState>) {
  subscriptionStore.setState({ ...initialState, ...partial });
}

beforeEach(() => {
  jest.clearAllMocks();
  setStore({});
});

// Next due: Spotify 7 Jan, Netflix 20 Jan. Yearly cost: Adobe > Zoom > Netflix > Spotify.
const netflix = buildSubscription({ id: 'n', name: 'Netflix', anchorDate: '2026-01-20' });
const spotify = buildSubscription({ id: 's', name: 'Spotify', amount: 11900, category: 'music' });
const adobe = buildSubscription({
  id: 'a',
  name: 'Adobe',
  amount: 167500,
  status: 'cancelled',
  category: 'productivity',
});
const zoom = buildSubscription({ id: 'z', name: 'Zoom', amount: 99900, status: 'cancelled' });
const NAMES = /^(Netflix|Spotify|Adobe|Zoom)$/;

/** Row titles in display order. */
const rowNames = () => screen.queryAllByText(NAMES).map((node) => String(node.props.children));

async function renderList() {
  setStore({ status: 'ready', subscriptions: [zoom, netflix, adobe, spotify] });
  await renderWithProviders(<SubscriptionsScreen />);
}

describe('SubscriptionsScreen', () => {
  it('shows a loading state while subscriptions load', async () => {
    setStore({ status: 'loading' });
    await renderWithProviders(<SubscriptionsScreen />);
    expect(screen.getByText('Loading subscriptions…')).toBeOnTheScreen();
  });

  it('shows an error state with a retry that reloads', async () => {
    const hydrate = jest.fn().mockResolvedValue(undefined);
    setStore({ status: 'error', error: 'Disk unavailable', hydrate });
    await renderWithProviders(<SubscriptionsScreen />);

    expect(screen.getByText("Couldn't load your subscriptions")).toBeOnTheScreen();
    expect(screen.getByText('Disk unavailable')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(hydrate).toHaveBeenCalled();
  });

  it('shows an empty state that leads to the add screen', async () => {
    setStore({ status: 'ready' });
    await renderWithProviders(<SubscriptionsScreen />);

    expect(screen.getByText('No subscriptions yet')).toBeOnTheScreen();
    await fireEvent.press(screen.getAllByRole('button', { name: 'Add subscription' })[1]!);
    expect(mockRouter.push).toHaveBeenCalledWith('/subscription/new');
  });

  it('lists subscriptions with formatted INR prices and opens details', async () => {
    setStore({
      status: 'ready',
      subscriptions: [
        buildSubscription({
          id: 'n',
          name: 'Netflix',
          amount: 64900,
          paymentsTrackedFrom: '2026-03-07',
        }),
        buildSubscription({ id: 'a', name: 'Adobe', amount: 167500, status: 'cancelled' }),
      ],
    });
    await renderWithProviders(<SubscriptionsScreen />);

    expect(screen.getByText('₹649.00 / month')).toBeOnTheScreen();
    expect(screen.getByText('₹1,675.00 / month')).toBeOnTheScreen();
    // "Cancelled" appears on the filter chip and as the cancelled row's caption.
    expect(screen.getAllByText('Cancelled')).toHaveLength(2);
    expect(screen.getByText('Next: 7 Mar 2026')).toBeOnTheScreen();

    await fireEvent.press(screen.getByText('Netflix'));
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: '/subscription/[id]',
      params: { id: 'n' },
    });
  });

  it('shows the next unpaid renewal: overdue until paid, then the following one', async () => {
    const netflix = buildSubscription({ id: 'n', name: 'Netflix' }); // due 7 Jan, unpaid
    setStore({ status: 'ready', subscriptions: [netflix] });
    await renderWithProviders(<SubscriptionsScreen />);
    expect(screen.getByText('Overdue since 7 Jan 2026')).toBeOnTheScreen();

    setStore({
      status: 'ready',
      subscriptions: [netflix],
      payments: [
        buildPaidPayment({ id: 'p1', subscriptionId: 'n', dueDate: '2026-01-07' }),
        buildPaidPayment({ id: 'p2', subscriptionId: 'n', dueDate: '2026-02-07' }),
      ],
    });
    await renderWithProviders(<SubscriptionsScreen />);
    expect(screen.getByText('Next: 7 Mar 2026')).toBeOnTheScreen();
  });

  it('filters by status with counts', async () => {
    setStore({
      status: 'ready',
      subscriptions: [
        buildSubscription({ id: 'n', name: 'Netflix' }),
        buildSubscription({ id: 'a', name: 'Adobe', status: 'cancelled' }),
      ],
    });
    await renderWithProviders(<SubscriptionsScreen />);

    await fireEvent.press(screen.getByRole('button', { name: 'Cancelled, 1' }));

    expect(screen.getByText('Adobe')).toBeOnTheScreen();
    expect(screen.queryByText('Netflix')).not.toBeOnTheScreen();
  });

  it('moves a cancelled subscription from the Active to the Cancelled filter immediately', async () => {
    setStore({ status: 'ready' });
    const saved = await subscriptionStore.getState().addSubscription(buildSubscriptionInput());
    await renderWithProviders(<SubscriptionsScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Active, 1' }));
    expect(screen.getByText('Netflix')).toBeOnTheScreen();

    await act(async () => {
      await subscriptionStore.getState().updateSubscription(saved.id, { status: 'cancelled' });
    });

    expect(screen.queryByText('Netflix')).not.toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Active, 0' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancelled, 1' }));
    expect(screen.getByText('Netflix')).toBeOnTheScreen();
  });

  it('drops a subscription removed from the list from every filter and count', async () => {
    setStore({ status: 'ready' });
    await subscriptionStore.getState().addSubscription(buildSubscriptionInput({ name: 'Spotify' }));
    const saved = await subscriptionStore
      .getState()
      .addSubscription(buildSubscriptionInput({ status: 'cancelled' }));
    await renderWithProviders(<SubscriptionsScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Cancelled, 1' }));
    expect(screen.getByText('Netflix')).toBeOnTheScreen();

    await act(async () => {
      await subscriptionStore.getState().removeFromList(saved.id);
    });

    expect(screen.queryByText('Netflix')).not.toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Cancelled, 0' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'All, 1' })).toBeOnTheScreen();
  });

  describe('search, filter and sort', () => {
    it('searches by name and restores the list when search is closed', async () => {
      await renderList();
      expect(screen.queryByLabelText('Search by name')).not.toBeOnTheScreen();

      await fireEvent.press(screen.getByRole('button', { name: 'Search subscriptions' }));
      const field = screen.getByLabelText('Search by name');
      expect(field.props.autoFocus).toBe(true);
      await fireEvent.changeText(field, '  FLIX ');
      expect(rowNames()).toEqual(['Netflix']);
      // Status counts follow the search.
      expect(screen.getByRole('button', { name: 'All, 1' })).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: 'Cancelled, 0' })).toBeOnTheScreen();

      await fireEvent.press(screen.getByRole('button', { name: 'Close search' }));
      expect(screen.queryByLabelText('Search by name')).not.toBeOnTheScreen();
      expect(rowNames()).toEqual(['Spotify', 'Netflix', 'Adobe', 'Zoom']);
    });

    it('filters by category from the filter panel, with counts', async () => {
      await renderList();
      await fireEvent.press(screen.getByRole('button', { name: 'Filter and sort' }));

      expect(screen.getByLabelText('Category')).toBeOnTheScreen();
      expect(
        screen.getByRole('button', { name: 'All categories, 4', selected: true }),
      ).toBeOnTheScreen();
      await fireEvent.press(screen.getByRole('button', { name: 'Entertainment, 2' }));
      expect(rowNames()).toEqual(['Netflix', 'Zoom']);
      expect(screen.getByRole('button', { name: 'Active, 1' })).toBeOnTheScreen();

      // Category options don't disappear when other filters change; counts do.
      await fireEvent.press(screen.getByRole('button', { name: 'Active, 1' }));
      expect(screen.getByRole('button', { name: 'Productivity, 0' })).toBeOnTheScreen();
    });

    it('sorts by name, price and next payment', async () => {
      await renderList();
      expect(rowNames()).toEqual(['Spotify', 'Netflix', 'Adobe', 'Zoom']);
      await fireEvent.press(screen.getByRole('button', { name: 'Filter and sort' }));
      expect(screen.getByLabelText('Sort by')).toBeOnTheScreen();

      await fireEvent.press(screen.getByRole('button', { name: 'Name (A–Z)' }));
      expect(rowNames()).toEqual(['Adobe', 'Netflix', 'Spotify', 'Zoom']);
      await fireEvent.press(screen.getByRole('button', { name: 'Price (highest first)' }));
      expect(rowNames()).toEqual(['Adobe', 'Zoom', 'Netflix', 'Spotify']);
      await fireEvent.press(screen.getByRole('button', { name: 'Next payment' }));
      expect(rowNames()).toEqual(['Spotify', 'Netflix', 'Adobe', 'Zoom']);
    });

    it('summarises hidden panel choices and resets them', async () => {
      await renderList();
      await fireEvent.press(screen.getByRole('button', { name: 'Filter and sort' }));
      await fireEvent.press(screen.getByRole('button', { name: 'Entertainment, 2' }));
      await fireEvent.press(screen.getByRole('button', { name: 'Price (highest first)' }));
      await fireEvent.press(screen.getByRole('button', { name: 'Hide filter and sort' }));

      expect(screen.getByText('Entertainment · Sorted by price')).toBeOnTheScreen();
      expect(rowNames()).toEqual(['Zoom', 'Netflix']);
      await fireEvent.press(screen.getByRole('button', { name: 'Reset' }));

      expect(screen.queryByText('Entertainment · Sorted by price')).not.toBeOnTheScreen();
      expect(rowNames()).toEqual(['Spotify', 'Netflix', 'Adobe', 'Zoom']);
    });

    it('combines search, status and category', async () => {
      await renderList();
      await fireEvent.press(screen.getByRole('button', { name: 'Search subscriptions' }));
      await fireEvent.changeText(screen.getByLabelText('Search by name'), 'o');
      await fireEvent.press(screen.getByRole('button', { name: 'Cancelled, 2' }));
      expect(rowNames()).toEqual(['Adobe', 'Zoom']);

      await fireEvent.press(screen.getByRole('button', { name: 'Filter and sort' }));
      await fireEvent.press(screen.getByRole('button', { name: 'Entertainment, 1' }));
      expect(rowNames()).toEqual(['Zoom']);
    });

    it('explains an empty result and clears filters but keeps the sort', async () => {
      await renderList();
      await fireEvent.press(screen.getByRole('button', { name: 'Filter and sort' }));
      await fireEvent.press(screen.getByRole('button', { name: 'Name (A–Z)' }));
      await fireEvent.press(screen.getByRole('button', { name: 'Music, 1' }));
      await fireEvent.press(screen.getByRole('button', { name: 'Search subscriptions' }));
      await fireEvent.changeText(screen.getByLabelText('Search by name'), 'zzz');

      expect(rowNames()).toEqual([]);
      expect(screen.getByText('No matching subscriptions')).toBeOnTheScreen();
      expect(screen.getByText('No subscriptions in Music match “zzz”.')).toBeOnTheScreen();

      await fireEvent.press(screen.getByRole('button', { name: 'Clear filters' }));
      expect(screen.queryByLabelText('Search by name')).not.toBeOnTheScreen();
      expect(
        screen.getByRole('button', { name: 'All categories, 4', selected: true }),
      ).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: 'Name (A–Z)', selected: true })).toBeOnTheScreen();
      expect(rowNames()).toEqual(['Adobe', 'Netflix', 'Spotify', 'Zoom']);
    });

    it('shows the no-results state for an empty status', async () => {
      setStore({ status: 'ready', subscriptions: [netflix] });
      await renderWithProviders(<SubscriptionsScreen />);
      await fireEvent.press(screen.getByRole('button', { name: 'Cancelled, 0' }));
      expect(screen.getByText('No cancelled subscriptions.')).toBeOnTheScreen();
    });

    it('disables search and filters until there are subscriptions', async () => {
      setStore({ status: 'ready' });
      await renderWithProviders(<SubscriptionsScreen />);
      expect(screen.getByRole('button', { name: 'Search subscriptions' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Filter and sort' })).toBeDisabled();
    });
  });

  it('warns when some saved data could not be read', async () => {
    setStore({ status: 'ready', loadIssues: [{ kind: 'corrupted' }] });
    await renderWithProviders(<SubscriptionsScreen />);
    expect(screen.getByText(/Some saved data couldn.t be read/)).toBeOnTheScreen();
  });
});

describe('SubscriptionsScreen — prices in other currencies', () => {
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

  // Cloud: US$10.00 a month (₹800.00 at 0.0125), next due 10 Mar. Netflix: ₹649.00, 7 Mar.
  const cloud = buildSubscription({
    id: 'c',
    name: 'Cloud',
    currency: 'USD',
    amount: 1000,
    anchorDate: '2026-03-10',
    paymentsTrackedFrom: '2026-03-10',
  });
  const netflix = buildSubscription({
    id: 'n',
    name: 'Netflix',
    anchorDate: '2026-03-07',
    paymentsTrackedFrom: '2026-03-07',
  });

  it('shows the converted price first and the price as charged underneath', async () => {
    withRates();
    setStore({ status: 'ready', subscriptions: [cloud, netflix] });
    await renderWithProviders(<SubscriptionsScreen />);

    expect(screen.getByText('₹800.00 / month')).toBeOnTheScreen();
    expect(screen.getByText('US$10.00 / month · Next: 10 Mar 2026')).toBeOnTheScreen();
    // Display-currency rows are unchanged.
    expect(screen.getByText('₹649.00 / month')).toBeOnTheScreen();
    expect(screen.getByText('Next: 7 Mar 2026')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /Cloud/ })).toBeOnTheScreen();
  });

  it('keeps the original price when there is no rate, never with the display symbol', async () => {
    setStore({ status: 'ready', subscriptions: [cloud] });
    await renderWithProviders(<SubscriptionsScreen />);

    expect(screen.getByText('US$10.00 / month')).toBeOnTheScreen();
    expect(screen.getByText('Not converted · Next: 10 Mar 2026')).toBeOnTheScreen();
    expect(screen.queryByText(/₹/)).toBeNull();
  });
});
