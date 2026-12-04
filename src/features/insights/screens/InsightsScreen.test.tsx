import { fireEvent, screen } from '@testing-library/react-native';

import { subscriptionStore } from '@/store/useSubscriptionStore';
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
const subscriptions = [
  buildSubscription({ id: 'netflix', name: 'Netflix', amount: 64900 }), // monthly from 7 Jan
  buildSubscription({
    id: 'spotify',
    name: 'Spotify',
    amount: 11900,
    category: 'music',
    anchorDate: '2026-03-01',
  }),
  buildSubscription({
    id: 'domain',
    name: 'Domain',
    amount: 120000,
    billingCycle: 'yearly',
    category: 'utilities',
    anchorDate: '2025-12-20',
  }),
  buildSubscription({
    id: 'adobe',
    name: 'Adobe',
    amount: 167500,
    category: 'productivity',
    status: 'cancelled',
  }),
];

beforeEach(() => {
  jest.clearAllMocks();
  setStore({});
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

  it('defaults to this month: actual charges, previous month comparison and categories', async () => {
    setStore({ status: 'ready', subscriptions });
    await renderWithProviders(<InsightsScreen />);

    expect(screen.getByRole('button', { name: 'This month', selected: true })).toBeOnTheScreen();
    expect(screen.getByText('₹768.00')).toBeOnTheScreen();
    expect(
      screen.getByText('1 Mar 2026 – 31 Mar 2026, including charges due later this month'),
    ).toBeOnTheScreen();
    expect(screen.getByText('vs ₹649.00 in the previous month')).toBeOnTheScreen();
    expect(screen.getByLabelText('Up 18% from the previous month')).toBeOnTheScreen();

    expect(screen.getByText('Entertainment')).toBeOnTheScreen();
    expect(screen.getByText('85%')).toBeOnTheScreen();
    expect(screen.getByText('Music')).toBeOnTheScreen();
    expect(screen.getByText('15%')).toBeOnTheScreen();
    // No yearly renewal in March; cancelled Adobe never counts.
    expect(screen.queryByText('Utilities')).toBeNull();
    expect(screen.queryByText('Productivity')).toBeNull();
  });

  it('updates totals, comparison and categories when the range changes', async () => {
    setStore({ status: 'ready', subscriptions });
    await renderWithProviders(<InsightsScreen />);

    await fireEvent.press(screen.getByRole('button', { name: '3 months' }));
    // Jan–Mar: 3 × Netflix + Spotify. Oct–Dec: the yearly Domain renewal.
    expect(screen.getByText('₹2,066.00')).toBeOnTheScreen();
    expect(screen.getByText('vs ₹1,200.00 in the previous 3 months')).toBeOnTheScreen();
    expect(screen.getByLabelText('Up 72% from the previous 3 months')).toBeOnTheScreen();
    expect(screen.queryByText('Utilities')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: '12 months' }));
    expect(screen.getByRole('button', { name: '12 months', selected: true })).toBeOnTheScreen();
    expect(screen.getByText('₹3,266.00')).toBeOnTheScreen();
    expect(
      screen.getByText('1 Apr 2025 – 31 Mar 2026, including charges due later this month'),
    ).toBeOnTheScreen();
    expect(
      screen.getByText('No charges in the previous 12 months to compare with'),
    ).toBeOnTheScreen();
    expect(screen.queryByLabelText(/from the previous 12 months/)).toBeNull();
    expect(screen.getByText('Utilities')).toBeOnTheScreen();
    expect(screen.getByText('₹1,200.00')).toBeOnTheScreen();
  });

  it('shows a calm message instead of categories when nothing was charged in the range', async () => {
    setStore({
      status: 'ready',
      subscriptions: [buildSubscription({ id: 'later', anchorDate: '2026-04-01' })],
    });
    await renderWithProviders(<InsightsScreen />);

    expect(screen.getByText('₹0.00')).toBeOnTheScreen();
    expect(screen.getByText('No charges in this period.')).toBeOnTheScreen();
    expect(screen.queryByText(/NaN/)).toBeNull();
  });
});
