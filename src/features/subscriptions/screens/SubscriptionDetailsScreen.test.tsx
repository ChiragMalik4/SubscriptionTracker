import { act, fireEvent, screen } from '@testing-library/react-native';
import { Alert, type AlertButton, Linking } from 'react-native';

import { reminderPermissionStore } from '@/notifications/reminderPermission';

import { DEFAULT_SETTINGS } from '@/config/app.config';
import { settingsStore } from '@/store/useSettingsStore';
import { exchangeRateStore } from '@/store/useExchangeRateStore';
import { subscriptionStore } from '@/store/useSubscriptionStore';
import { notificationsMock } from '@/test/expoNotificationsMock';
import { renderWithProviders } from '@/test/render';
import { buildFailedPayment, buildPaidPayment } from '@/test/paymentFixtures';
import { buildSubscription, buildSubscriptionInput } from '@/test/subscriptionFixtures';

import { SubscriptionDetailsScreen } from './SubscriptionDetailsScreen';

const mockRouter = {
  push: jest.fn(),
  back: jest.fn(),
  replace: jest.fn(),
  canGoBack: jest.fn(() => true),
};

jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  Stack: { Screen: () => null },
}));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/lib/hooks/useToday', () => ({ useToday: () => '2026-03-05' }));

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
  notificationsMock.reset();
  reminderPermissionStore.setState({ permission: 'granted' });
  settingsStore.setState({ status: 'ready', settings: { ...DEFAULT_SETTINGS } });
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

/**
 * Saves an active monthly subscription with a paid (7 Jan) and a failed (7 Feb) payment through the
 * real app store and repository (mocked device storage), so cancelling runs the real persistence path.
 */
async function saveSubscriptionWithHistory() {
  subscriptionStore.setState({ subscriptions: [], payments: [] });
  const { addSubscription, recordPayment } = subscriptionStore.getState();
  const saved = await addSubscription(buildSubscriptionInput({ anchorDate: '2026-01-07' }));
  await recordPayment(saved.id, {
    dueDate: '2026-01-07',
    amount: 64900,
    status: 'paid',
    paidOn: '2026-01-07',
  });
  await recordPayment(saved.id, {
    dueDate: '2026-02-07',
    amount: 64900,
    status: 'failed',
    attemptedOn: '2026-02-07',
  });
  return saved;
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
    // Quarterly from 7 Jan, nothing recorded yet.
    expect(screen.getByText('Payment overdue since 7 Jan 2026')).toBeOnTheScreen();
    expect(screen.getByText('No payments recorded yet.')).toBeOnTheScreen();
  });

  it('lists payment history and moves the next due date past the latest paid occurrence', async () => {
    subscriptionStore.setState({
      payments: [
        buildFailedPayment({
          id: 'f',
          subscriptionId: 'n',
          dueDate: '2026-01-07',
          attemptedOn: '2026-01-06',
        }),
        buildPaidPayment({
          id: 'p',
          subscriptionId: 'n',
          dueDate: '2026-01-07',
          paidOn: '2026-01-08',
          amount: 59900, // the price at the time — kept after the price changed
          note: 'UPI',
        }),
        buildPaidPayment({ id: 'other', subscriptionId: 'x', dueDate: '2026-02-07' }),
      ],
    });
    await renderWithProviders(<SubscriptionDetailsScreen id="n" />);

    expect(screen.getByText('Next payment due 7 Apr 2026 · in 33 days')).toBeOnTheScreen();
    expect(screen.getByText('₹599.00')).toBeOnTheScreen();
    expect(screen.getByText('Paid 8 Jan 2026')).toBeOnTheScreen();
    expect(screen.getByText('For the 7 Jan 2026 billing date · UPI')).toBeOnTheScreen();
    expect(screen.getByText('Failed attempt 6 Jan 2026')).toBeOnTheScreen();
    expect(screen.getByText('Failed')).toBeOnTheScreen();
    expect(screen.queryByText('Paid 7 Feb 2026')).toBeNull(); // another subscription's payment
  });

  it('opens the record-payment screen for active subscriptions only', async () => {
    await renderWithProviders(<SubscriptionDetailsScreen id="n" />);
    await fireEvent.press(screen.getByRole('button', { name: 'Record payment' }));
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: '/subscription/[id]/payment',
      params: { id: 'n' },
    });

    subscriptionStore.setState({ subscriptions: [{ ...netflix, status: 'cancelled' }] });
    await renderWithProviders(<SubscriptionDetailsScreen id="n" />);
    expect(screen.queryByRole('button', { name: 'Record payment' })).not.toBeOnTheScreen();
    expect(screen.queryByText(/^Next payment due|^Payment overdue/)).toBeNull();
  });

  it('deletes a payment after confirmation', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const removePayment = jest.fn().mockResolvedValue(undefined);
    subscriptionStore.setState({
      payments: [buildPaidPayment({ id: 'p', subscriptionId: 'n' })],
      removePayment,
    });
    await renderWithProviders(<SubscriptionDetailsScreen id="n" />);

    await fireEvent.press(screen.getByRole('button', { name: 'Delete payment of 7 Jan 2026' }));
    expect(alert).toHaveBeenCalledWith(
      'Delete this payment?',
      expect.any(String),
      expect.any(Array),
    );
    await pressAlertButton(alert, 'Cancel');
    expect(removePayment).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: 'Delete payment of 7 Jan 2026' }));
    await pressAlertButton(alert, 'Delete');
    expect(removePayment).toHaveBeenCalledWith('p');
  });

  it('opens the edit screen', async () => {
    await renderWithProviders(<SubscriptionDetailsScreen id="n" />);
    await fireEvent.press(screen.getByRole('button', { name: 'Edit subscription' }));
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: '/subscription/[id]/edit',
      params: { id: 'n' },
    });
  });

  it('cancels after confirmation: moves to Cancelled and keeps the payment history', async () => {
    const saved = await saveSubscriptionWithHistory();
    const paymentsBefore = subscriptionStore.getState().payments;
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await renderWithProviders(<SubscriptionDetailsScreen id={saved.id} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Cancel subscription' }));
    expect(alert).toHaveBeenCalledWith(
      'Cancel Netflix?',
      'Are you sure you want to cancel this subscription? It will move to Cancelled. Your payment history will be preserved.',
      expect.any(Array),
    );
    await pressAlertButton(alert, 'Cancel subscription');

    const state = subscriptionStore.getState();
    expect(state.subscriptions).toEqual([
      expect.objectContaining({ id: saved.id, status: 'cancelled' }),
    ]);
    // Payment records are neither modified nor deleted.
    expect(state.payments).toBe(paymentsBefore);
    expect(state.payments).toHaveLength(2);

    expect(screen.getByText('Cancelled')).toBeOnTheScreen();
    expect(screen.getByText('Paid 7 Jan 2026')).toBeOnTheScreen();
    expect(screen.getByText('Failed attempt 7 Feb 2026')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Cancel subscription' })).not.toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Record payment' })).not.toBeOnTheScreen();
    expect(
      screen.getByRole('button', { name: 'Permanently delete subscription' }),
    ).toBeOnTheScreen();
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it('keeps the subscription active when the cancellation is not confirmed', async () => {
    const updateSubscription = jest.fn();
    subscriptionStore.setState({ updateSubscription });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await renderWithProviders(<SubscriptionDetailsScreen id="n" />);

    await fireEvent.press(screen.getByRole('button', { name: 'Cancel subscription' }));
    await pressAlertButton(alert, 'Keep subscription');

    expect(updateSubscription).not.toHaveBeenCalled();
    expect(subscriptionStore.getState().subscriptions).toEqual([netflix]);
  });

  it('only changes the status when cancelling', async () => {
    const updateSubscription = jest.fn().mockResolvedValue({ ...netflix, status: 'cancelled' });
    subscriptionStore.setState({ updateSubscription });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await renderWithProviders(<SubscriptionDetailsScreen id="n" />);

    await fireEvent.press(screen.getByRole('button', { name: 'Cancel subscription' }));
    await pressAlertButton(alert, 'Cancel subscription');

    expect(updateSubscription).toHaveBeenCalledTimes(1);
    expect(updateSubscription).toHaveBeenCalledWith('n', { status: 'cancelled' });
  });

  it('reports a failed cancellation and stays active', async () => {
    subscriptionStore.setState({
      updateSubscription: jest.fn().mockRejectedValue(new Error('Disk full')),
    });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await renderWithProviders(<SubscriptionDetailsScreen id="n" />);

    await fireEvent.press(screen.getByRole('button', { name: 'Cancel subscription' }));
    await pressAlertButton(alert, 'Cancel subscription');

    expect(alert).toHaveBeenLastCalledWith('Couldn’t cancel', 'Disk full');
    expect(screen.getByText('Active')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Cancel subscription' })).toBeEnabled();
  });

  it('offers no cancellation for an already-cancelled subscription', async () => {
    subscriptionStore.setState({ subscriptions: [{ ...netflix, status: 'cancelled' }] });
    await renderWithProviders(<SubscriptionDetailsScreen id="n" />);

    expect(screen.queryByRole('button', { name: 'Cancel subscription' })).not.toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Edit subscription' })).toBeOnTheScreen();
    expect(
      screen.getByRole('button', { name: 'Remove subscription from the list' }),
    ).toBeOnTheScreen();
    expect(
      screen.getByRole('button', { name: 'Permanently delete subscription' }),
    ).toBeOnTheScreen();
  });

  it('asks for confirmation and does nothing when cancelled', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await renderWithProviders(<SubscriptionDetailsScreen id="n" />);

    await fireEvent.press(screen.getByRole('button', { name: 'Permanently delete subscription' }));
    expect(alert).toHaveBeenCalledWith(
      'Permanently delete Netflix?',
      'This permanently deletes the subscription and all of its historical payment records ' +
        '(0 payment records), which will no longer count in Insights. To keep the history, ' +
        'cancel it instead. This can’t be undone.',
      expect.any(Array),
    );

    await pressAlertButton(alert, 'Cancel');
    expect(subscriptionStore.getState().subscriptions).toEqual([netflix]);
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it('deletes after confirmation and navigates back', async () => {
    const removeSubscription = jest.fn().mockResolvedValue(undefined);
    subscriptionStore.setState({ removeSubscription });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await renderWithProviders(<SubscriptionDetailsScreen id="n" />);

    await fireEvent.press(screen.getByRole('button', { name: 'Permanently delete subscription' }));
    await pressAlertButton(alert, 'Delete permanently');

    expect(removeSubscription).toHaveBeenCalledWith('n');
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it('reports a failed delete and stays on the screen', async () => {
    subscriptionStore.setState({
      removeSubscription: jest.fn().mockRejectedValue(new Error('Disk full')),
    });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await renderWithProviders(<SubscriptionDetailsScreen id="n" />);

    await fireEvent.press(screen.getByRole('button', { name: 'Permanently delete subscription' }));
    await pressAlertButton(alert, 'Delete permanently');

    expect(alert).toHaveBeenLastCalledWith('Couldn’t delete', 'Disk full');
    expect(mockRouter.back).not.toHaveBeenCalled();
    expect(screen.getByText('Netflix', { exact: true })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Permanently delete subscription' })).toBeEnabled();
  });

  describe('removing or permanently deleting', () => {
    it('offers Cancel and Permanently delete for an active subscription, never Remove', async () => {
      await renderWithProviders(<SubscriptionDetailsScreen id="n" />);
      expect(screen.getByRole('button', { name: 'Cancel subscription' })).toBeOnTheScreen();
      expect(
        screen.getByRole('button', { name: 'Permanently delete subscription' }),
      ).toBeOnTheScreen();
      expect(
        screen.queryByRole('button', { name: 'Remove subscription from the list' }),
      ).not.toBeOnTheScreen();
    });

    it('removes a cancelled subscription from the list, keeping its payment history', async () => {
      const saved = await saveSubscriptionWithHistory();
      await subscriptionStore.getState().updateSubscription(saved.id, { status: 'cancelled' });
      const history = subscriptionStore.getState().payments;
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
      await renderWithProviders(<SubscriptionDetailsScreen id={saved.id} />);

      await fireEvent.press(
        screen.getByRole('button', { name: 'Remove subscription from the list' }),
      );
      expect(alert).toHaveBeenCalledWith(
        'Remove Netflix from the list?',
        'It will no longer appear in your subscriptions. Its 2 payment records stay in your ' +
          'payment history and keep counting in Insights. This can’t be undone.',
        expect.any(Array),
      );
      await pressAlertButton(alert, 'Remove from list');

      expect(subscriptionStore.getState().subscriptions).toEqual([]);
      expect(subscriptionStore.getState().payments).toEqual(history);
      expect(mockRouter.back).toHaveBeenCalledTimes(1);
      // No "not found" flash while navigating back.
      expect(screen.queryByText('Subscription not found')).not.toBeOnTheScreen();
    });

    it('does nothing when removal is not confirmed', async () => {
      const removeFromList = jest.fn();
      subscriptionStore.setState({
        subscriptions: [{ ...netflix, status: 'cancelled' }],
        removeFromList,
      });
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
      await renderWithProviders(<SubscriptionDetailsScreen id="n" />);
      await fireEvent.press(
        screen.getByRole('button', { name: 'Remove subscription from the list' }),
      );
      await pressAlertButton(alert, 'Cancel');
      expect(removeFromList).not.toHaveBeenCalled();
      expect(mockRouter.back).not.toHaveBeenCalled();
    });

    it('reports a failed removal and stays on the screen', async () => {
      subscriptionStore.setState({
        subscriptions: [{ ...netflix, status: 'cancelled' }],
        removeFromList: jest.fn().mockRejectedValue(new Error('Disk full')),
      });
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
      await renderWithProviders(<SubscriptionDetailsScreen id="n" />);
      await fireEvent.press(
        screen.getByRole('button', { name: 'Remove subscription from the list' }),
      );
      await pressAlertButton(alert, 'Remove from list');

      expect(alert).toHaveBeenLastCalledWith('Couldn’t remove', 'Disk full');
      expect(mockRouter.back).not.toHaveBeenCalled();
      expect(
        screen.getByRole('button', { name: 'Remove subscription from the list' }),
      ).toBeEnabled();
    });

    it('permanently deletes a cancelled subscription with all of its payment records', async () => {
      const saved = await saveSubscriptionWithHistory();
      await subscriptionStore.getState().updateSubscription(saved.id, { status: 'cancelled' });
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
      await renderWithProviders(<SubscriptionDetailsScreen id={saved.id} />);

      await fireEvent.press(
        screen.getByRole('button', { name: 'Permanently delete subscription' }),
      );
      expect(alert).toHaveBeenCalledWith(
        'Permanently delete Netflix?',
        'This permanently deletes the subscription and all of its historical payment records ' +
          '(2 payment records), which will no longer count in Insights. To keep the history, ' +
          'remove it from the list instead. This can’t be undone.',
        expect.any(Array),
      );
      await pressAlertButton(alert, 'Delete permanently');

      expect(subscriptionStore.getState()).toMatchObject({ subscriptions: [], payments: [] });
      expect(mockRouter.back).toHaveBeenCalledTimes(1);
    });
  });

  describe('reminders', () => {
    // Quarterly from 7 Jan, tracked from 7 Apr: next due 7 Apr, so reminded on 6 Apr at 9:00.
    const upcoming = { ...netflix, paymentsTrackedFrom: '2026-04-07' };

    it('shows when the next reminder is sent', async () => {
      subscriptionStore.setState({ subscriptions: [upcoming] });
      await renderWithProviders(<SubscriptionDetailsScreen id="n" />);
      expect(screen.getByText('Reminders')).toBeOnTheScreen();
      expect(screen.getByText('Reminder on 6 Apr 2026 at 9:00 am')).toBeOnTheScreen();
      expect(screen.getByText('Sent 1 day before each payment, at 9:00 am.')).toBeOnTheScreen();
    });

    it('explains that overdue payments get no reminder', async () => {
      await renderWithProviders(<SubscriptionDetailsScreen id="n" />); // due 7 Jan: overdue
      expect(screen.getByText('No reminder for this payment')).toBeOnTheScreen();
    });

    it('reads the permission when it is not known yet', async () => {
      reminderPermissionStore.setState({ permission: 'unknown' });
      subscriptionStore.setState({ subscriptions: [upcoming] });
      await renderWithProviders(<SubscriptionDetailsScreen id="n" />);
      expect(await screen.findByText('Reminder on 6 Apr 2026 at 9:00 am')).toBeOnTheScreen();
    });

    it('turns reminders on from the details screen', async () => {
      notificationsMock.setPermission('undetermined', { afterRequest: 'granted' });
      reminderPermissionStore.setState({ permission: 'undetermined' });
      subscriptionStore.setState({ subscriptions: [upcoming] });
      await renderWithProviders(<SubscriptionDetailsScreen id="n" />);

      expect(screen.getByText('Reminders are off')).toBeOnTheScreen();
      await fireEvent.press(screen.getByRole('button', { name: 'Turn on reminders' }));
      expect(await screen.findByText('Reminder on 6 Apr 2026 at 9:00 am')).toBeOnTheScreen();
    });

    it('stays off when the prompt is refused', async () => {
      notificationsMock.setPermission('undetermined', { afterRequest: 'denied' });
      reminderPermissionStore.setState({ permission: 'undetermined' });
      await renderWithProviders(<SubscriptionDetailsScreen id="n" />);
      await fireEvent.press(screen.getByRole('button', { name: 'Turn on reminders' }));
      expect(screen.getByText('Reminders are off')).toBeOnTheScreen();
    });

    it('sends the user to system settings when notifications are blocked', async () => {
      const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
      reminderPermissionStore.setState({ permission: 'blocked' });
      await renderWithProviders(<SubscriptionDetailsScreen id="n" />);

      expect(screen.getByText('Notifications are blocked')).toBeOnTheScreen();
      await fireEvent.press(screen.getByRole('button', { name: 'Open settings' }));
      expect(openSettings).toHaveBeenCalled();
    });

    it('follows the reminder lead time from Settings', async () => {
      settingsStore.setState({ settings: { ...DEFAULT_SETTINGS, reminderDaysBefore: 3 } });
      subscriptionStore.setState({ subscriptions: [upcoming] });
      await renderWithProviders(<SubscriptionDetailsScreen id="n" />);
      expect(screen.getByText('Reminder on 4 Apr 2026 at 9:00 am')).toBeOnTheScreen();
      expect(screen.getByText('Sent 3 days before each payment, at 9:00 am.')).toBeOnTheScreen();
    });

    it('says when reminders are turned off in Settings', async () => {
      settingsStore.setState({ settings: { ...DEFAULT_SETTINGS, reminderDaysBefore: null } });
      subscriptionStore.setState({ subscriptions: [upcoming] });
      await renderWithProviders(<SubscriptionDetailsScreen id="n" />);
      expect(screen.getByText('Payment reminders are turned off')).toBeOnTheScreen();
      expect(screen.queryByText(/Reminder on/)).not.toBeOnTheScreen();
      expect(screen.queryByRole('button', { name: 'Turn on reminders' })).not.toBeOnTheScreen();
    });

    it('has no reminders for cancelled subscriptions', async () => {
      subscriptionStore.setState({ subscriptions: [{ ...upcoming, status: 'cancelled' }] });
      await renderWithProviders(<SubscriptionDetailsScreen id="n" />);
      expect(screen.queryByText('Reminders')).not.toBeOnTheScreen();
      expect(screen.queryByText(/Reminder on/)).not.toBeOnTheScreen();
    });
  });

  it('shows a not-found state for unknown ids', async () => {
    await renderWithProviders(<SubscriptionDetailsScreen id="missing" />);
    expect(screen.getByText('Subscription not found')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Go back' }));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it('treats a malformed id param as not found', async () => {
    await renderWithProviders(<SubscriptionDetailsScreen id={null} />);
    expect(screen.getByText('Subscription not found')).toBeOnTheScreen();
    expect(screen.queryByText('Netflix')).not.toBeOnTheScreen();
  });

  it('goes Home from not-found when there is no history (cold-start deep link)', async () => {
    mockRouter.canGoBack.mockReturnValueOnce(false);
    await renderWithProviders(<SubscriptionDetailsScreen id="missing" />);
    await fireEvent.press(screen.getByRole('button', { name: 'Go back' }));
    expect(mockRouter.replace).toHaveBeenCalledWith('/');
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it('shows loading until the store is ready', async () => {
    subscriptionStore.setState({ status: 'loading', subscriptions: [] });
    await renderWithProviders(<SubscriptionDetailsScreen id="n" />);
    expect(screen.getByText('Loading…')).toBeOnTheScreen();
  });
});

describe('SubscriptionDetailsScreen — another currency', () => {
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

  const cloud = buildSubscription({ id: 'c', name: 'Cloud', currency: 'USD', amount: 1000 });
  const paidUsd = buildPaidPayment({ id: 'p', subscriptionId: 'c', currency: 'USD', amount: 1000 });

  beforeEach(() => {
    subscriptionStore.setState({ subscriptions: [cloud], payments: [paidUsd] });
  });

  it('shows amounts in their own currency with their converted value', async () => {
    withRates();
    await renderWithProviders(<SubscriptionDetailsScreen id="c" />);
    expect(screen.getByText('US$10.00')).toBeOnTheScreen();
    expect(screen.getByText('≈ ₹800.00')).toBeOnTheScreen();
    expect(screen.getByText('US$10.00 / month')).toBeOnTheScreen();
    expect(screen.getAllByText('US$10.00 (≈ ₹800.00)')).toHaveLength(2); // monthly cost + payment
    expect(screen.getByText('US$120.00 (≈ ₹9,600.00)')).toBeOnTheScreen();
    expect(screen.getByText('Converted at rates from 4 Mar 2026')).toBeOnTheScreen();
  });

  it('says when there is no rate, never showing a converted guess', async () => {
    await renderWithProviders(<SubscriptionDetailsScreen id="c" />);
    expect(screen.getByText('Not converted: no exchange rate yet')).toBeOnTheScreen();
    expect(screen.getAllByText('US$10.00').length).toBeGreaterThan(0);
    expect(screen.queryByText(/≈/)).toBeNull();
  });
});
