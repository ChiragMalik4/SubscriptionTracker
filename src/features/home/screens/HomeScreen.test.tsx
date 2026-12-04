import { fireEvent, screen } from '@testing-library/react-native';

import { subscriptionStore } from '@/store/useSubscriptionStore';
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
});
const domain = buildSubscription({
  id: 'domain',
  name: 'Domain',
  amount: 120000,
  billingCycle: 'yearly',
  category: 'utilities',
  anchorDate: '2025-12-20',
});
const adobe = buildSubscription({
  id: 'adobe',
  name: 'Adobe',
  amount: 167500,
  anchorDate: '2026-01-06',
  status: 'cancelled',
});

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

  it('summarises real spend from active subscriptions only', async () => {
    setStore({ status: 'ready', subscriptions: [netflix, spotify, domain, adobe] });
    await renderWithProviders(<HomeScreen />);

    // Normalised: 649 + 119 + 1,200 / 12 a month. Adobe is cancelled.
    expect(screen.getAllByText('₹868.00')).toHaveLength(2); // summary + stat card
    expect(screen.getByText('₹10,416.00 a year, averaged across billing cycles')).toBeOnTheScreen();
    expect(screen.getByText('3')).toBeOnTheScreen();
    expect(screen.queryByText('Adobe')).toBeNull();
  });

  it('labels the month-over-month badge as actual charges', async () => {
    setStore({ status: 'ready', subscriptions: [netflix, spotify, domain, adobe] });
    await renderWithProviders(<HomeScreen />);

    // March: Netflix + Spotify; February: Netflix only.
    expect(screen.getByText('Charged in Mar')).toBeOnTheScreen();
    expect(screen.getByText('₹768.00')).toBeOnTheScreen();
    expect(screen.getByLabelText('Up 18% from charges in Feb')).toBeOnTheScreen();
    expect(screen.getByText('Actual charges vs ₹649.00 in Feb')).toBeOnTheScreen();
  });

  it('hides the badge when last month had no charges', async () => {
    setStore({ status: 'ready', subscriptions: [spotify] });
    await renderWithProviders(<HomeScreen />);

    expect(screen.getByText('No charges in Feb to compare with')).toBeOnTheScreen();
    expect(screen.queryByLabelText(/from charges in Feb/)).toBeNull();
  });

  it('lists upcoming renewals soonest first and navigates', async () => {
    setStore({ status: 'ready', subscriptions: [spotify, domain, netflix, adobe] });
    await renderWithProviders(<HomeScreen />);

    expect(screen.getByText('Renews in 2 days')).toBeOnTheScreen(); // Netflix, 7 Mar
    expect(screen.getByText('Renews in 27 days')).toBeOnTheScreen(); // Spotify, 1 Apr
    expect(screen.queryByText('Domain')).toBeNull(); // December: outside 30 days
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

  it('says when nothing renews soon', async () => {
    setStore({ status: 'ready', subscriptions: [domain] });
    await renderWithProviders(<HomeScreen />);
    expect(screen.getByText('No renewals in the next 30 days.')).toBeOnTheScreen();
  });
});
