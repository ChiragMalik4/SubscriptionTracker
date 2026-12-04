import { act, fireEvent, screen } from '@testing-library/react-native';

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

  it('warns when some saved data could not be read', async () => {
    setStore({ status: 'ready', loadIssues: [{ kind: 'corrupted' }] });
    await renderWithProviders(<SubscriptionsScreen />);
    expect(screen.getByText(/Some saved data couldn.t be read/)).toBeOnTheScreen();
  });
});
