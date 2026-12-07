import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Alert, type AlertButton } from 'react-native';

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
    await subscriptionStore.getState().replaceAll({ subscriptions: [netflix], payments: [paid] });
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
