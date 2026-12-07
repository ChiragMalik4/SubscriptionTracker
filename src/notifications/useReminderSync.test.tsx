import { act, renderHook, waitFor } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';

import { DEFAULT_SETTINGS } from '@/config/app.config';
import { settingsStore } from '@/store/useSettingsStore';
import { subscriptionStore } from '@/store/useSubscriptionStore';
import { notificationsMock } from '@/test/expoNotificationsMock';
import { buildPaidPayment } from '@/test/paymentFixtures';
import { buildSubscription } from '@/test/subscriptionFixtures';

import { reminderPermissionStore } from './reminderPermission';
import { parseReminderData } from './reminderRequests';
import { useReminderSync } from './useReminderSync';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/lib/hooks/useToday', () => ({ useToday: () => '2026-01-01' }));

const initialState = subscriptionStore.getState();
const initialSettings = settingsStore.getState();
// Due 7 Jan (reminder 6 Jan, 9:00) and 20 Jan (reminder 19 Jan, 9:00).
const netflix = buildSubscription({ id: 'n', name: 'Netflix' });
const spotify = buildSubscription({ id: 's', name: 'Spotify', anchorDate: '2026-01-20' });
const adobe = buildSubscription({ id: 'a', name: 'Adobe', status: 'cancelled' });

let foreground: ((state: AppStateStatus) => void) | undefined;

/** Our reminders as [subscriptionId, fire date], sorted. */
const reminders = () =>
  notificationsMock
    .scheduled()
    .flatMap((r) => {
      const data = parseReminderData(r.content.data);
      if (!data) return [];
      const { date } = r.trigger as { date: Date };
      return [[data.subscriptionId, date.toISOString()] as const];
    })
    .sort();
const at = (day: number) => new Date(2026, 0, day, 9, 0).toISOString();

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 0, 1, 12, 0), advanceTimers: true });
  notificationsMock.reset();
  reminderPermissionStore.setState({ permission: 'unknown' });
  subscriptionStore.setState({ ...initialState, status: 'ready', subscriptions: [], payments: [] });
  settingsStore.setState({
    ...initialSettings,
    status: 'ready',
    settings: { ...DEFAULT_SETTINGS },
  });
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    foreground = listener;
    return { remove: jest.fn() };
  });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('useReminderSync', () => {
  it('schedules one reminder per active subscription once the data is ready', async () => {
    subscriptionStore.setState({ subscriptions: [netflix, spotify, adobe] });
    await renderHook(() => useReminderSync());

    await waitFor(() =>
      expect(reminders()).toEqual([
        ['n', at(6)],
        ['s', at(19)],
      ]),
    );
  });

  it('leaves the schedule untouched until the data has loaded, or when loading failed', async () => {
    const other = notificationsMock.addScheduled({
      data: { kind: 'payment-reminder', subscriptionId: 'old', signature: 'x' },
    });
    subscriptionStore.setState({ status: 'loading' });
    await renderHook(() => useReminderSync());
    await act(async () => {
      subscriptionStore.setState({ status: 'error' });
    });
    await waitFor(() => expect(reminderPermissionStore.getState().permission).toBe('granted'));
    expect(notificationsMock.scheduled().map((r) => r.identifier)).toEqual([other]);
  });

  it('waits for the settings before touching the schedule', async () => {
    const old = notificationsMock.addScheduled({
      data: { kind: 'payment-reminder', subscriptionId: 'old', signature: 'x' },
    });
    settingsStore.setState({ status: 'loading' });
    subscriptionStore.setState({ subscriptions: [netflix] });
    await renderHook(() => useReminderSync());
    await waitFor(() => expect(reminderPermissionStore.getState().permission).toBe('granted'));
    expect(notificationsMock.scheduled().map((r) => r.identifier)).toEqual([old]);

    await act(async () => {
      settingsStore.setState({ status: 'error' });
    });
    expect(notificationsMock.scheduled().map((r) => r.identifier)).toEqual([old]);

    await act(async () => {
      settingsStore.setState({ status: 'ready' });
    });
    await waitFor(() => expect(reminders()).toEqual([['n', at(6)]]));
  });

  it('moves reminders when the lead time changes and clears them when turned off', async () => {
    const other = notificationsMock.addScheduled({ title: 'Not ours', data: {} });
    subscriptionStore.setState({ subscriptions: [netflix, spotify] });
    await renderHook(() => useReminderSync());
    await waitFor(() => expect(reminders()).toHaveLength(2));

    await act(async () => {
      settingsStore.setState({ settings: { ...DEFAULT_SETTINGS, reminderDaysBefore: 3 } });
    });
    await waitFor(() =>
      expect(reminders()).toEqual([
        ['n', at(4)],
        ['s', at(17)],
      ]),
    );
    // Exactly one reminder per subscription: the old ones were replaced, not added to.
    expect(notificationsMock.scheduled()).toHaveLength(3);

    await act(async () => {
      settingsStore.setState({ settings: { ...DEFAULT_SETTINGS, reminderDaysBefore: null } });
    });
    await waitFor(() => expect(reminders()).toEqual([]));
    expect(notificationsMock.scheduled().map((r) => r.identifier)).toEqual([other]);

    await act(async () => {
      settingsStore.setState({ settings: { ...DEFAULT_SETTINGS, reminderDaysBefore: 0 } });
    });
    await waitFor(() =>
      expect(reminders()).toEqual([
        ['n', at(7)],
        ['s', at(20)],
      ]),
    );
  });

  it('reschedules after a payment, and cancels on cancellation and deletion', async () => {
    subscriptionStore.setState({ subscriptions: [netflix, spotify] });
    await renderHook(() => useReminderSync());
    await waitFor(() => expect(reminders()).toHaveLength(2));

    await act(async () => {
      subscriptionStore.setState({
        payments: [buildPaidPayment({ id: 'p', subscriptionId: 'n', dueDate: '2026-01-07' })],
      });
    });
    await waitFor(() =>
      expect(reminders()).toEqual([
        ['n', new Date(2026, 1, 6, 9, 0).toISOString()],
        ['s', at(19)],
      ]),
    );

    await act(async () => {
      subscriptionStore.setState({ subscriptions: [{ ...netflix, status: 'cancelled' }, spotify] });
    });
    await waitFor(() => expect(reminders()).toEqual([['s', at(19)]]));

    await act(async () => {
      subscriptionStore.setState({ subscriptions: [{ ...netflix, status: 'cancelled' }] });
    });
    await waitFor(() => expect(reminders()).toEqual([]));
  });

  it('reconciles with what survived a restart instead of duplicating it', async () => {
    subscriptionStore.setState({ subscriptions: [netflix] });
    const first = await renderHook(() => useReminderSync());
    await waitFor(() => expect(reminders()).toHaveLength(1));
    const [before] = notificationsMock.scheduled();
    await first.unmount();

    await renderHook(() => useReminderSync()); // app relaunched; the OS kept the schedule
    await waitFor(() => expect(reminderPermissionStore.getState().permission).toBe('granted'));
    await waitFor(() => expect(notificationsMock.scheduled()).toEqual([before]));
  });

  it('clears our reminders without permission and leaves other notifications alone', async () => {
    const other = notificationsMock.addScheduled({ title: 'Not ours', data: {} });
    notificationsMock.addScheduled({
      data: { kind: 'payment-reminder', subscriptionId: 'n', signature: 'stale' },
    });
    notificationsMock.setPermission('denied', { canAskAgain: false });
    subscriptionStore.setState({ subscriptions: [netflix] });
    await renderHook(() => useReminderSync());

    await waitFor(() =>
      expect(notificationsMock.scheduled().map((r) => r.identifier)).toEqual([other]),
    );
  });

  it('schedules once permission is granted', async () => {
    notificationsMock.setPermission('undetermined', { afterRequest: 'granted' });
    subscriptionStore.setState({ subscriptions: [netflix] });
    await renderHook(() => useReminderSync());
    await waitFor(() => expect(reminderPermissionStore.getState().permission).toBe('undetermined'));
    expect(reminders()).toEqual([]);

    await act(async () => {
      await reminderPermissionStore.getState().request();
    });
    await waitFor(() => expect(reminders()).toEqual([['n', at(6)]]));
  });

  it('drops reminders whose time passed when the app returns to the foreground', async () => {
    subscriptionStore.setState({ subscriptions: [netflix, spotify] });
    await renderHook(() => useReminderSync());
    await waitFor(() => expect(reminders()).toHaveLength(2));

    jest.setSystemTime(new Date(2026, 0, 6, 9, 30)); // Netflix's reminder time has passed
    await act(async () => {
      foreground?.('active');
    });
    await waitFor(() => expect(reminders()).toEqual([['s', at(19)]]));
  });
});
