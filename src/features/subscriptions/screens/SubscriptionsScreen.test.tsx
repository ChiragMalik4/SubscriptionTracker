import { fireEvent, screen } from '@testing-library/react-native';

import { subscriptionStore } from '@/store/useSubscriptionStore';
import { renderWithProviders } from '@/test/render';
import { buildSubscription } from '@/test/subscriptionFixtures';

import { SubscriptionsScreen } from './SubscriptionsScreen';

const mockRouter = { push: jest.fn(), back: jest.fn() };

jest.mock('expo-router', () => ({ useRouter: () => mockRouter }));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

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
        buildSubscription({ id: 'n', name: 'Netflix', amount: 64900 }),
        buildSubscription({ id: 'a', name: 'Adobe', amount: 167500, status: 'cancelled' }),
      ],
    });
    await renderWithProviders(<SubscriptionsScreen />);

    expect(screen.getByText('₹649.00 / month')).toBeOnTheScreen();
    expect(screen.getByText('₹1,675.00 / month')).toBeOnTheScreen();
    // "Cancelled" appears on the filter chip and as the cancelled row's caption.
    expect(screen.getAllByText('Cancelled')).toHaveLength(2);
    expect(screen.getByText(/^Next: /)).toBeOnTheScreen();

    await fireEvent.press(screen.getByText('Netflix'));
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: '/subscription/[id]',
      params: { id: 'n' },
    });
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

  it('warns when some saved data could not be read', async () => {
    setStore({ status: 'ready', loadIssues: [{ kind: 'corrupted' }] });
    await renderWithProviders(<SubscriptionsScreen />);
    expect(screen.getByText(/Some saved data couldn.t be read/)).toBeOnTheScreen();
  });
});
