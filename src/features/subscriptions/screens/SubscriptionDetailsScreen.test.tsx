import { act, fireEvent, screen } from '@testing-library/react-native';
import { Alert, type AlertButton } from 'react-native';

import { subscriptionStore } from '@/store/useSubscriptionStore';
import { renderWithProviders } from '@/test/render';
import { buildSubscription } from '@/test/subscriptionFixtures';

import { SubscriptionDetailsScreen } from './SubscriptionDetailsScreen';

const mockRouter = { push: jest.fn(), back: jest.fn() };

jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  Stack: { Screen: () => null },
}));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const initialState = subscriptionStore.getState();
const netflix = buildSubscription({
  id: 'n',
  name: 'Netflix',
  amount: 64900,
  billingCycle: 'quarterly',
  notes: 'Family plan',
});

beforeEach(() => {
  jest.clearAllMocks();
  subscriptionStore.setState({ ...initialState, status: 'ready', subscriptions: [netflix] });
});

/**
 * Presses the button with `text` in the most recent Alert.alert call, inside `act`, awaiting the
 * handler (e.g. the whole async delete) so every resulting state update is flushed.
 */
async function pressAlertButton(alertSpy: jest.SpyInstance, text: string) {
  const buttons = alertSpy.mock.calls.at(-1)?.[2] as AlertButton[] | undefined;
  const button = buttons?.find((b) => b.text === text);
  if (!button) throw new Error(`No "${text}" button in the last alert`);
  // A button without onPress (e.g. Cancel) just dismisses the alert.
  await act(async () => {
    await button.onPress?.();
  });
}

describe('SubscriptionDetailsScreen', () => {
  it('shows the subscription with derived costs', async () => {
    await renderWithProviders(<SubscriptionDetailsScreen id="n" />);

    expect(screen.getByText('Quarterly price')).toBeOnTheScreen();
    expect(screen.getByText('₹649.00')).toBeOnTheScreen();
    expect(screen.getByText('₹649.00 / quarter')).toBeOnTheScreen();
    expect(screen.getByText('₹216.33')).toBeOnTheScreen(); // monthly: 64900 × 4 / 12
    expect(screen.getByText('₹2,596.00')).toBeOnTheScreen(); // yearly
    expect(screen.getByText('Family plan')).toBeOnTheScreen();
    expect(screen.getByText(/^Next billing /)).toBeOnTheScreen();
  });

  it('opens the edit screen', async () => {
    await renderWithProviders(<SubscriptionDetailsScreen id="n" />);
    await fireEvent.press(screen.getByRole('button', { name: 'Edit subscription' }));
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: '/subscription/[id]/edit',
      params: { id: 'n' },
    });
  });

  it('asks for confirmation and does nothing when cancelled', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await renderWithProviders(<SubscriptionDetailsScreen id="n" />);

    await fireEvent.press(screen.getByRole('button', { name: 'Delete subscription' }));
    expect(alert).toHaveBeenCalledWith('Delete Netflix?', expect.any(String), expect.any(Array));

    await pressAlertButton(alert, 'Cancel');
    expect(subscriptionStore.getState().subscriptions).toEqual([netflix]);
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it('deletes after confirmation and navigates back', async () => {
    const removeSubscription = jest.fn().mockResolvedValue(undefined);
    subscriptionStore.setState({ removeSubscription });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await renderWithProviders(<SubscriptionDetailsScreen id="n" />);

    await fireEvent.press(screen.getByRole('button', { name: 'Delete subscription' }));
    await pressAlertButton(alert, 'Delete');

    expect(removeSubscription).toHaveBeenCalledWith('n');
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it('reports a failed delete and stays on the screen', async () => {
    subscriptionStore.setState({
      removeSubscription: jest.fn().mockRejectedValue(new Error('Disk full')),
    });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await renderWithProviders(<SubscriptionDetailsScreen id="n" />);

    await fireEvent.press(screen.getByRole('button', { name: 'Delete subscription' }));
    await pressAlertButton(alert, 'Delete');

    expect(alert).toHaveBeenLastCalledWith('Couldn’t delete', 'Disk full');
    expect(mockRouter.back).not.toHaveBeenCalled();
    expect(screen.getByText('Netflix', { exact: true })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Delete subscription' })).toBeEnabled();
  });

  it('shows a not-found state for unknown ids', async () => {
    await renderWithProviders(<SubscriptionDetailsScreen id="missing" />);
    expect(screen.getByText('Subscription not found')).toBeOnTheScreen();
  });

  it('shows loading until the store is ready', async () => {
    subscriptionStore.setState({ status: 'loading', subscriptions: [] });
    await renderWithProviders(<SubscriptionDetailsScreen id="n" />);
    expect(screen.getByText('Loading…')).toBeOnTheScreen();
  });
});
