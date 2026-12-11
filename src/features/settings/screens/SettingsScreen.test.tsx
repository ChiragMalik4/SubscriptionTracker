import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Alert, type AlertButton, Linking } from 'react-native';

import { DEFAULT_SETTINGS } from '@/config/app.config';
import { reminderPermissionStore } from '@/notifications/reminderPermission';
import { exchangeRateStore } from '@/store/useExchangeRateStore';
import { settingsStore } from '@/store/useSettingsStore';
import { subscriptionStore } from '@/store/useSubscriptionStore';
import { notificationsMock } from '@/test/expoNotificationsMock';
import { buildPaidPayment } from '@/test/paymentFixtures';
import { renderWithProviders } from '@/test/render';
import { buildSubscription } from '@/test/subscriptionFixtures';

import { SettingsScreen } from './SettingsScreen';

const mockFiles = { share: jest.fn(), pick: jest.fn() };
// Lazy: the factory runs before `mockFiles` is initialised.
jest.mock('../backupFiles', () => ({
  get deviceBackupFiles() {
    return mockFiles;
  },
}));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const initialSubscriptions = subscriptionStore.getState();
const initialSettings = settingsStore.getState();
const netflix = buildSubscription({ id: 'n', name: 'Netflix' });
const paid = buildPaidPayment({ id: 'p', subscriptionId: 'n' });

let alert: jest.SpyInstance;
const lastAlert = () => alert.mock.calls.at(-1) as [string, string?, AlertButton[]?];

async function pressAlertButton(text: string) {
  const button = lastAlert()[2]?.find((b) => b.text === text);
  if (!button) throw new Error(`No "${text}" button in the last alert`);
  await act(async () => {
    button.onPress?.();
  });
}

beforeEach(async () => {
  jest.clearAllMocks();
  notificationsMock.reset();
  reminderPermissionStore.setState({ permission: 'granted' });
  await subscriptionStore.getState().clearAll();
  await settingsStore.getState().clear();
  subscriptionStore.setState({
    ...initialSubscriptions,
    status: 'ready',
    subscriptions: [],
    payments: [],
  });
  settingsStore.setState({
    ...initialSettings,
    status: 'ready',
    writable: true,
    issues: [],
    settings: { ...DEFAULT_SETTINGS },
  });
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});

afterEach(() => alert.mockRestore());

describe('SettingsScreen — layout', () => {
  it('shows its sections, without an account row (there are no accounts)', async () => {
    await renderWithProviders(<SettingsScreen />);
    for (const title of ['App preferences', 'Data & backup', 'About', 'App version']) {
      expect(screen.getByText(title)).toBeOnTheScreen();
    }
    expect(screen.queryByText(/account/i)).not.toBeOnTheScreen();
  });
});

describe('SettingsScreen — preferences', () => {
  it('changes the display currency, saying that saved amounts never change', async () => {
    await renderWithProviders(<SettingsScreen />);
    expect(screen.getByText('INR (₹)')).toBeOnTheScreen();
    expect(screen.getByText(/saved amounts never change/)).toBeOnTheScreen();
    // A single currency needs no rates: no refresh, nothing sent.
    expect(
      screen.getByText('Everything is in INR, so no exchange rates are needed.'),
    ).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Refresh rates' })).not.toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'USD' }));
    await waitFor(() => expect(settingsStore.getState().settings.currency).toBe('USD'));
    expect(screen.getByText('USD ($)')).toBeOnTheScreen();
  });

  describe('exchange rates', () => {
    const usd = buildSubscription({ id: 'u', name: 'Cloud', currency: 'USD', amount: 1299 });
    const initialRates = exchangeRateStore.getState();
    const ensureRates = jest.fn();

    beforeEach(() => {
      subscriptionStore.setState({ subscriptions: [netflix, usd] });
      exchangeRateStore.setState({
        ...initialRates,
        status: 'ready',
        cache: {
          INR: {
            table: { base: 'INR', observedOn: '2026-12-05', rates: { USD: 0.012 } },
            fetchedAt: new Date().toISOString(),
          },
        },
        failures: {},
        refreshing: {},
        ensureRates,
      });
    });

    afterEach(() => exchangeRateStore.setState(initialRates, true));

    it('shows the rate date, refreshes on request and says what is sent', async () => {
      ensureRates.mockResolvedValue('updated');
      await renderWithProviders(<SettingsScreen />);
      expect(screen.getByText('Converted at rates from 5 Dec 2026')).toBeOnTheScreen();
      expect(screen.getByText(/Only currency codes are sent/)).toBeOnTheScreen();

      await fireEvent.press(screen.getByRole('button', { name: 'Refresh rates' }));
      expect(ensureRates).toHaveBeenCalledWith('INR', ['USD'], { force: true });
      expect(screen.queryByText(/Couldn’t get exchange rates/)).not.toBeOnTheScreen();
    });

    it('says when rates couldn’t be refreshed and shows the offline state', async () => {
      ensureRates.mockImplementation(async () => {
        exchangeRateStore.setState({
          failures: { INR: { at: new Date().toISOString(), kind: 'network' } },
        });
        return 'failed';
      });
      await renderWithProviders(<SettingsScreen />);
      await fireEvent.press(screen.getByRole('button', { name: 'Refresh rates' }));
      expect(
        screen.getByText('Couldn’t get exchange rates. Check your connection and try again.'),
      ).toBeOnTheScreen();
      expect(screen.getByText('Converted at rates from 5 Dec 2026 · offline')).toBeOnTheScreen();
    });

    it('marks the rates out of date once they pass 48 hours, while the screen stays open', async () => {
      jest.useFakeTimers();
      try {
        const HOUR = 60 * 60 * 1000;
        exchangeRateStore.setState({
          cache: {
            INR: {
              table: { base: 'INR', observedOn: '2026-12-05', rates: { USD: 0.012 } },
              fetchedAt: new Date(Date.now() - 47 * HOUR).toISOString(),
            },
          },
        });
        await renderWithProviders(<SettingsScreen />);
        expect(screen.getByText('Converted at rates from 5 Dec 2026')).toBeOnTheScreen();

        await act(async () => jest.advanceTimersByTime(HOUR + 1));
        expect(
          screen.getByText('Converted at rates from 5 Dec 2026 · out of date'),
        ).toBeOnTheScreen();
      } finally {
        jest.useRealTimers();
      }
    });
  });

  it('saves the appearance', async () => {
    await renderWithProviders(<SettingsScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Dark' }));
    await waitFor(() => expect(settingsStore.getState().settings.theme).toBe('dark'));
  });

  it('sets the reminder lead time or turns reminders off', async () => {
    await renderWithProviders(<SettingsScreen />);
    expect(screen.getByRole('button', { name: '1 day before' })).toBeSelected();
    await fireEvent.press(screen.getByRole('button', { name: '7 days before' }));
    await waitFor(() => expect(settingsStore.getState().settings.reminderDaysBefore).toBe(7));
    await fireEvent.press(screen.getByRole('button', { name: 'Off' }));
    await waitFor(() => expect(settingsStore.getState().settings.reminderDaysBefore).toBeNull());
  });

  it('offers to turn notifications on when reminders can’t be delivered', async () => {
    reminderPermissionStore.setState({ permission: 'denied' });
    notificationsMock.setPermission('denied', { afterRequest: 'granted' });
    await renderWithProviders(<SettingsScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Turn on notifications' }));
    await waitFor(() => expect(reminderPermissionStore.getState().permission).toBe('granted'));
  });

  it('sends a blocked user to the system settings', async () => {
    reminderPermissionStore.setState({ permission: 'blocked' });
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    await renderWithProviders(<SettingsScreen />);
    expect(screen.getByText(/Notifications are blocked for SubTrack/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Open settings' }));
    expect(openSettings).toHaveBeenCalledTimes(1);
    openSettings.mockRestore();
  });

  it('explains a permission request that failed', async () => {
    const initialPermission = reminderPermissionStore.getState();
    reminderPermissionStore.setState({
      permission: 'denied',
      request: () => Promise.reject(new Error('Not available')),
    });
    await renderWithProviders(<SettingsScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Turn on notifications' }));
    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith('Couldn’t turn on notifications', 'Not available'),
    );
    reminderPermissionStore.setState({ request: initialPermission.request });
  });

  it('reports a change that couldn’t be saved and keeps the old value', async () => {
    settingsStore.setState({
      update: () => Promise.reject(new Error('Saved by a newer version')),
    });
    await renderWithProviders(<SettingsScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'EUR' }));
    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith('Couldn’t change currency', 'Saved by a newer version'),
    );
    expect(settingsStore.getState().settings.currency).toBe('INR');
    settingsStore.setState({ update: initialSettings.update });
  });

  it('explains settings saved by a newer version', async () => {
    settingsStore.setState({ issues: [{ kind: 'newer-version', version: 3 }] });
    await renderWithProviders(<SettingsScreen />);
    expect(screen.getByText(/saved by a newer version of SubTrack/)).toBeOnTheScreen();
  });
});

describe('SettingsScreen — backup and data', () => {
  async function seed() {
    await subscriptionStore
      .getState()
      .replaceAll({ subscriptions: [netflix], payments: [paid], removedSubscriptionIds: [] });
  }

  it('exports a backup through the share sheet', async () => {
    await seed();
    mockFiles.share.mockResolvedValue(true);
    await renderWithProviders(<SettingsScreen />);
    await fireEvent.press(screen.getByText('Export backup'));

    await waitFor(() => expect(mockFiles.share).toHaveBeenCalledTimes(1));
    const [text] = mockFiles.share.mock.calls[0] as [string];
    expect(JSON.parse(text)).toMatchObject({
      format: 'subtrack-backup',
      data: { subscriptions: [{ id: 'n' }], payments: [{ id: 'p' }] },
    });
    expect(alert).not.toHaveBeenCalled();
  });

  it('warns before exporting a backup that leaves data out', async () => {
    await seed();
    subscriptionStore.setState({
      exportSnapshot: async () => ({
        subscriptions: [netflix],
        payments: [],
        removedSubscriptionIds: [],
        exclusions: {
          hiddenPayments: 2,
          invalidRecords: 0,
          unreadable: false,
          recoveryCopies: [],
        },
      }),
    });
    await renderWithProviders(<SettingsScreen />);
    await fireEvent.press(screen.getByText('Export backup'));

    await waitFor(() => expect(lastAlert()[0]).toBe('This backup won’t include everything'));
    expect(lastAlert()[1]).toMatch(/2 payments without a subscription/);
    await pressAlertButton('Cancel');
    expect(mockFiles.share).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByText('Export backup'));
    await waitFor(() => expect(lastAlert()[0]).toBe('This backup won’t include everything'));
    mockFiles.share.mockResolvedValue(true);
    await pressAlertButton('Export anyway');
    await waitFor(() => expect(mockFiles.share).toHaveBeenCalledTimes(1));
    subscriptionStore.setState({ exportSnapshot: initialSubscriptions.exportSnapshot });
  });

  it('imports a backup after confirmation, replacing data and settings', async () => {
    await seed();
    const backup = JSON.stringify({
      format: 'subtrack-backup',
      formatVersion: 1,
      exportedAt: '2026-03-31T12:00:00.000Z',
      settings: { version: 1, settings: { currency: 'EUR', theme: 'dark', reminderDaysBefore: 3 } },
      data: { version: 3, subscriptions: [{ ...netflix, id: 'x', name: 'Disney+' }], payments: [] },
    });
    mockFiles.pick.mockResolvedValue({ kind: 'file', name: 'b.json', text: backup });
    await renderWithProviders(<SettingsScreen />);
    await fireEvent.press(screen.getByText('Import backup'));

    await waitFor(() => expect(lastAlert()[0]).toBe('Replace all data?'));
    expect(lastAlert()[1]).toMatch(/made on 31 Mar 2026 has 1 subscription and 0 payments/);
    await pressAlertButton('Replace');

    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith(
        'Import complete',
        'Imported 1 subscription and 0 payments.',
      ),
    );
    expect(subscriptionStore.getState().subscriptions.map((s) => s.name)).toEqual(['Disney+']);
    expect(settingsStore.getState().settings).toEqual({
      currency: 'EUR',
      theme: 'dark',
      reminderDaysBefore: 3,
    });
  });

  it('rejects an invalid file without changing anything', async () => {
    await seed();
    mockFiles.pick.mockResolvedValue({ kind: 'file', name: 'x.json', text: '{"hello": 1}' });
    await renderWithProviders(<SettingsScreen />);
    await fireEvent.press(screen.getByText('Import backup'));
    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith(
        'Can’t import this file',
        'This file isn’t a SubTrack backup.\n\nNothing was changed.',
      ),
    );
    expect(subscriptionStore.getState().subscriptions).toEqual([netflix]);
  });

  describe('when something goes wrong', () => {
    afterEach(() =>
      subscriptionStore.setState({
        exportSnapshot: initialSubscriptions.exportSnapshot,
        replaceAll: initialSubscriptions.replaceAll,
      }),
    );

    const validBackup = JSON.stringify({
      format: 'subtrack-backup',
      formatVersion: 1,
      exportedAt: '2026-03-31T12:00:00.000Z',
      settings: { version: 1, settings: DEFAULT_SETTINGS },
      data: { version: 3, subscriptions: [{ ...netflix, id: 'x' }], payments: [] },
    });

    it('explains a backup that couldn’t be created', async () => {
      subscriptionStore.setState({ exportSnapshot: () => Promise.reject(new Error('io')) });
      await renderWithProviders(<SettingsScreen />);
      await fireEvent.press(screen.getByText('Export backup'));
      await waitFor(() => expect(alert).toHaveBeenCalledWith('Couldn’t create a backup', 'io'));
      expect(mockFiles.share).not.toHaveBeenCalled();
    });

    it('explains a share that failed, or that isn’t available', async () => {
      await seed();
      mockFiles.share.mockRejectedValueOnce(new Error('Share sheet closed unexpectedly'));
      await renderWithProviders(<SettingsScreen />);
      await fireEvent.press(screen.getByText('Export backup'));
      await waitFor(() =>
        expect(alert).toHaveBeenCalledWith(
          'Couldn’t export the backup',
          'Share sheet closed unexpectedly',
        ),
      );

      mockFiles.share.mockResolvedValueOnce(false);
      await fireEvent.press(screen.getByText('Export backup'));
      await waitFor(() =>
        expect(alert).toHaveBeenCalledWith(
          'Can’t export',
          'Sharing files isn’t available on this device.',
        ),
      );
    });

    it('says “Please try again.” for an error without a message', async () => {
      await seed();
      mockFiles.share.mockRejectedValueOnce('unknown');
      await renderWithProviders(<SettingsScreen />);
      await fireEvent.press(screen.getByText('Export backup'));
      await waitFor(() =>
        expect(alert).toHaveBeenCalledWith('Couldn’t export the backup', 'Please try again.'),
      );
    });

    it('explains a file that couldn’t be opened, or is too large', async () => {
      mockFiles.pick.mockRejectedValueOnce(new Error('Permission denied'));
      await renderWithProviders(<SettingsScreen />);
      await fireEvent.press(screen.getByText('Import backup'));
      await waitFor(() =>
        expect(alert).toHaveBeenCalledWith('Couldn’t open the file', 'Permission denied'),
      );

      mockFiles.pick.mockResolvedValueOnce({ kind: 'too-large' });
      await fireEvent.press(screen.getByText('Import backup'));
      await waitFor(() =>
        expect(alert).toHaveBeenLastCalledWith(
          'Can’t import this file',
          expect.stringMatching(/too large/i),
        ),
      );
    });

    it('treats dismissing the confirmation as Cancel', async () => {
      await seed();
      mockFiles.pick.mockResolvedValue({ kind: 'file', name: 'b.json', text: validBackup });
      await renderWithProviders(<SettingsScreen />);
      await fireEvent.press(screen.getByText('Import backup'));
      await waitFor(() => expect(lastAlert()[0]).toBe('Replace all data?'));

      const options = alert.mock.calls.at(-1)?.[3] as { onDismiss?: () => void };
      await act(async () => options.onDismiss?.());
      expect(subscriptionStore.getState().subscriptions).toEqual([netflix]);
      // The flow ended: the button works again.
      await fireEvent.press(screen.getByText('Import backup'));
      await waitFor(() => expect(mockFiles.pick).toHaveBeenCalledTimes(2));
    });

    it('reports a failed import with its reason, keeping the existing data', async () => {
      await seed();
      subscriptionStore.setState({ replaceAll: () => Promise.reject(new Error('Disk full')) });
      mockFiles.pick.mockResolvedValue({ kind: 'file', name: 'b.json', text: validBackup });
      await renderWithProviders(<SettingsScreen />);
      await fireEvent.press(screen.getByText('Import backup'));
      await waitFor(() => expect(lastAlert()[0]).toBe('Replace all data?'));
      await pressAlertButton('Replace');

      await waitFor(() =>
        expect(alert).toHaveBeenLastCalledWith(
          'Import failed',
          'Disk full\n\nNothing was changed: your existing data and settings are kept.',
        ),
      );
      expect(subscriptionStore.getState().subscriptions).toEqual([netflix]);
    });
  });

  it('does nothing when the picker is cancelled', async () => {
    mockFiles.pick.mockResolvedValue(null);
    await renderWithProviders(<SettingsScreen />);
    await fireEvent.press(screen.getByText('Import backup'));
    await waitFor(() => expect(mockFiles.pick).toHaveBeenCalled());
    expect(alert).not.toHaveBeenCalled();
  });

  it('clears all data after confirmation', async () => {
    await seed();
    await settingsStore.getState().update({ currency: 'GBP' });
    notificationsMock.addScheduled({
      data: { kind: 'payment-reminder', subscriptionId: 'n', signature: 's' },
    });
    const other = notificationsMock.addScheduled({ title: 'Other', data: {} });
    await renderWithProviders(<SettingsScreen />);
    await fireEvent.press(screen.getByText('Clear all data'));

    await waitFor(() => expect(lastAlert()[0]).toBe('Delete all data?'));
    await pressAlertButton('Delete everything');
    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith('All data deleted', 'SubTrack is back to a fresh start.'),
    );
    expect(subscriptionStore.getState()).toMatchObject({ subscriptions: [], payments: [] });
    expect(settingsStore.getState().settings).toEqual(DEFAULT_SETTINGS);
    expect(notificationsMock.scheduled().map((r) => r.identifier)).toEqual([other]);
  });

  it('never reports success when part of the deletion failed', async () => {
    await seed();
    settingsStore.setState({ clear: () => Promise.reject(new Error('io')) });
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    await renderWithProviders(<SettingsScreen />);
    await fireEvent.press(screen.getByText('Clear all data'));
    await waitFor(() => expect(lastAlert()[0]).toBe('Delete all data?'));
    await pressAlertButton('Delete everything');

    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith(
        'Not everything was deleted',
        'Couldn’t delete: settings. Please try again.',
      ),
    );
    expect(alert).not.toHaveBeenCalledWith('All data deleted', expect.anything());
    warn.mockRestore();
    settingsStore.setState({ clear: initialSettings.clear });
  });
});
