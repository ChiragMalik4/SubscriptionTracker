import {
  createExchangeRateCacheRepository,
  EXCHANGE_RATES_STORAGE_KEY,
} from '@/data/exchangeRates/exchangeRateCache';
import {
  createSettingsRepository,
  SETTINGS_BACKUP_KEY,
  SETTINGS_NEWER_BACKUP_KEY,
  SETTINGS_STORAGE_KEY,
} from '@/data/settings/settingsRepository';
import {
  IMPORT_SNAPSHOT_KEYS,
  LEGACY_IMPORT_BACKUP_KEY,
  readSnapshotSlots,
} from '@/data/subscriptions/importSnapshots';
import { type KeyValueStorage } from '@/data/storage/keyValueStorage';
import { createMemoryKeyValueStorage } from '@/data/storage/memoryKeyValueStorage';
import {
  createSubscriptionRepository,
  SUBSCRIPTIONS_BACKUP_KEY,
  SUBSCRIPTIONS_STORAGE_KEY,
} from '@/data/subscriptions/subscriptionRepository';
import { type AppSettings } from '@/domain/settings/settings';
import { buildPaidPayment } from '@/test/paymentFixtures';
import { buildSubscription, buildSubscriptionInput } from '@/test/subscriptionFixtures';

import {
  ClearAllError,
  clearAllData,
  type DataManagementDeps,
  importBackup,
  ImportFailedError,
  prepareExport,
  readBackup,
} from './dataManagement';
import { createExchangeRateStore } from './exchangeRateStore';
import { createSettingsStore } from './settingsStore';
import { createSubscriptionStore } from './subscriptionStore';

const NOW = new Date('2026-04-01T10:00:00.000Z');
const DEFAULTS: AppSettings = { currency: 'INR', theme: 'system', reminderDaysBefore: 1 };
const MINE: AppSettings = { currency: 'GBP', theme: 'dark', reminderDaysBefore: 3 };
const netflix = buildSubscription({ id: 'n', name: 'Netflix' });
const spotify = buildSubscription({ id: 's', name: 'Spotify' });
const paid = buildPaidPayment({ id: 'p', subscriptionId: 'n' });
const data = (subscriptions: unknown[], payments: unknown[] = []) =>
  JSON.stringify({ version: 4, subscriptions, payments, removedSubscriptionIds: [] });
const settingsData = (settings: unknown, version = 1) => JSON.stringify({ version, settings });

async function setup(
  initial: Record<string, string> = {},
  wrap: (storage: KeyValueStorage) => KeyValueStorage = (s) => s,
) {
  const memory = createMemoryKeyValueStorage(initial);
  const storage = wrap(memory);
  const subscriptions = createSubscriptionStore(
    createSubscriptionRepository(storage, { now: () => NOW }),
  );
  const settings = createSettingsStore(createSettingsRepository(storage, DEFAULTS), DEFAULTS);
  await Promise.all([subscriptions.getState().hydrate(), settings.getState().hydrate()]);
  const exchangeRates = createExchangeRateStore(createExchangeRateCacheRepository(storage), {
    fetchLatest: (base) =>
      Promise.resolve({ base, observedOn: '2026-04-01', rates: { USD: 0.012 } }),
  });
  await exchangeRates.getState().hydrate();
  const clearNotifications = jest.fn(async () => undefined);
  const deps: DataManagementDeps = {
    subscriptions,
    settings,
    exchangeRates,
    clearNotifications,
    now: () => NOW,
  };
  return { memory, deps, subscriptions, settings, exchangeRates, clearNotifications };
}

describe('export', () => {
  it('produces a backup that reads back to the same data and settings, with no warnings', async () => {
    const { deps } = await setup({
      [SUBSCRIPTIONS_STORAGE_KEY]: data([netflix], [paid]),
      [SETTINGS_STORAGE_KEY]: settingsData(MINE),
    });
    const prepared = await prepareExport(deps);
    expect(prepared).toMatchObject({ subscriptionCount: 1, paymentCount: 1, warnings: [] });

    const read = readBackup(prepared.text, NOW);
    expect(read).toEqual({
      kind: 'ready',
      backup: {
        settings: MINE,
        subscriptions: [netflix],
        payments: [paid],
        removedSubscriptionIds: [],
        exportedAt: NOW.toISOString(),
      },
    });
  });

  it("keeps a removed subscription's payments through export and import", async () => {
    const cancelled = { ...netflix, status: 'cancelled' as const };
    const source = await setup({ [SUBSCRIPTIONS_STORAGE_KEY]: data([cancelled, spotify], [paid]) });
    await source.subscriptions.getState().removeFromList('n');
    const read = readBackup((await prepareExport(source.deps)).text, NOW);
    if (read.kind !== 'ready') throw new Error('unreadable');
    expect(read.backup).toMatchObject({
      subscriptions: [spotify],
      payments: [paid],
      removedSubscriptionIds: ['n'],
    });

    const target = await setup();
    await importBackup(target.deps, read.backup);
    expect(target.subscriptions.getState()).toMatchObject({
      subscriptions: [spotify],
      payments: [paid],
    });
    const relaunched = await setup(target.memory.snapshot());
    expect(relaunched.subscriptions.getState().payments).toEqual([paid]);
  });

  it('never puts cached exchange rates in the backup', async () => {
    const usd = buildSubscription({ id: 'u', currency: 'USD', amount: 1599 });
    const { deps, exchangeRates } = await setup({
      [SUBSCRIPTIONS_STORAGE_KEY]: data([netflix, usd]),
    });
    await exchangeRates.getState().ensureRates('INR', ['USD']);
    const { text, warnings } = await prepareExport(deps);
    expect(warnings).toEqual([]);
    expect(Object.keys(JSON.parse(text))).toEqual([
      'format',
      'formatVersion',
      'exportedAt',
      'settings',
      'data',
    ]);
    expect(text).not.toContain('0.012');
    expect(JSON.parse(text).data.subscriptions[1]).toMatchObject({ currency: 'USD', amount: 1599 });
  });

  it('exports history that imports back after the subscription’s schedule was edited', async () => {
    const { deps, subscriptions } = await setup();
    const created = await subscriptions.getState().addSubscription(buildSubscriptionInput(), {
      status: 'paid',
      paidOn: '2026-03-07',
      amount: 64900,
    });
    // The recorded payment (due 7 Mar) is now off the schedule: history is kept as it was.
    await subscriptions.getState().updateSubscription(created.id, { anchorDate: '2026-01-10' });

    const prepared = await prepareExport(deps);
    expect(prepared.warnings).toEqual([]);
    const read = readBackup(prepared.text, NOW);
    expect(read.kind).toBe('ready');
    if (read.kind === 'ready') {
      const target = await setup();
      await importBackup(target.deps, read.backup);
      expect(target.subscriptions.getState().payments).toEqual(subscriptions.getState().payments);
    }
  });

  it('warns about hidden payments, damaged records and unreadable settings', async () => {
    const orphan = buildPaidPayment({ id: 'o', subscriptionId: 'gone' });
    const { deps } = await setup({
      [SUBSCRIPTIONS_STORAGE_KEY]: data([netflix, { id: 'broken' }], [paid, orphan]),
      [SETTINGS_STORAGE_KEY]: settingsData({}, 5),
    });
    const { warnings, paymentCount } = await prepareExport(deps);
    expect(paymentCount).toBe(1);
    expect(warnings).toEqual([
      '1 damaged record can’t be included.',
      '1 payment without a subscription isn’t shown in the app and won’t be included.',
      'These recovery copies are kept on this device and won’t be in the exported file:\n' +
        '• A copy of subscription data that couldn’t be read',
      'Your saved settings couldn’t be read, so default settings are included instead.',
    ]);
  });

  it('lists every recovery copy on the device, on every export while they exist', async () => {
    const { deps, subscriptions, memory } = await setup({
      [SUBSCRIPTIONS_STORAGE_KEY]: data([netflix], [paid]),
      [SETTINGS_BACKUP_KEY]: 'damaged settings',
      [SETTINGS_NEWER_BACKUP_KEY]: 'newer settings',
    });
    await subscriptions
      .getState()
      .replaceAll({ subscriptions: [spotify], payments: [], removedSubscriptionIds: [] });
    await subscriptions
      .getState()
      .replaceAll({ subscriptions: [netflix], payments: [], removedSubscriptionIds: [] });
    await memory.setItem('subtrack/subscriptions/backup-v1', 'v1 data');

    const expected = [
      'These recovery copies are kept on this device and won’t be in the exported file:\n' +
        '• A copy of your data from before an app update\n' +
        '• 2 copies of your data from before your last 2 imports\n' +
        '• A copy of settings that couldn’t be read\n' +
        '• A copy of settings saved by a newer version of SubTrack',
    ];
    expect((await prepareExport(deps)).warnings).toEqual(expected);
    expect((await prepareExport(deps)).warnings).toEqual(expected);
  });

  it('discloses the legacy pre-import copy, alone or with snapshots', async () => {
    const { deps, subscriptions } = await setup({
      [SUBSCRIPTIONS_STORAGE_KEY]: data([netflix]),
      [LEGACY_IMPORT_BACKUP_KEY]: 'early-build copy',
    });
    const header =
      'These recovery copies are kept on this device and won’t be in the exported file:\n';
    expect((await prepareExport(deps)).warnings).toEqual([
      header + '• A copy of your data from before your last import',
    ]);
    await subscriptions
      .getState()
      .replaceAll({ subscriptions: [spotify], payments: [], removedSubscriptionIds: [] });
    expect((await prepareExport(deps)).warnings).toEqual([
      header + '• 2 copies of your data from before your last 2 imports',
    ]);
  });

  it('describes a single pre-import copy', async () => {
    const { deps, subscriptions } = await setup({ [SUBSCRIPTIONS_STORAGE_KEY]: data([netflix]) });
    await subscriptions
      .getState()
      .replaceAll({ subscriptions: [spotify], payments: [], removedSubscriptionIds: [] });
    expect((await prepareExport(deps)).warnings).toEqual([
      'These recovery copies are kept on this device and won’t be in the exported file:\n' +
        '• A copy of your data from before your last import',
    ]);
  });

  it('warns when damaged settings would be exported as defaults', async () => {
    const copy =
      'These recovery copies are kept on this device and won’t be in the exported file:\n' +
      '• A copy of settings that couldn’t be read';
    const corrupted = await setup({ [SETTINGS_STORAGE_KEY]: '{oops' });
    expect((await prepareExport(corrupted.deps)).warnings).toEqual([
      copy,
      'Your saved settings couldn’t be read, so default settings are included instead.',
    ]);
    const partly = await setup({
      [SETTINGS_STORAGE_KEY]: settingsData({ ...MINE, theme: 'sepia' }),
    });
    expect((await prepareExport(partly.deps)).warnings).toEqual([
      copy,
      'Some saved settings couldn’t be read, so their defaults are included instead.',
    ]);
    // Once the user saves a setting, the stored settings are whole again; the copy remains.
    await partly.settings.getState().update({ theme: 'dark' });
    expect((await prepareExport(partly.deps)).warnings).toEqual([copy]);
  });

  it('warns when the stored data could not be read at all', async () => {
    const { deps } = await setup({ [SUBSCRIPTIONS_STORAGE_KEY]: 'garbage' });
    const { warnings } = await prepareExport(deps);
    expect(warnings[0]).toBe(
      'Your saved subscription data couldn’t be read, so it isn’t included.',
    );
  });
});

describe('import', () => {
  const backupOf = async (initial: Record<string, string>) => {
    const { deps } = await setup(initial);
    const read = readBackup((await prepareExport(deps)).text, NOW);
    if (read.kind !== 'ready') throw new Error('unreadable');
    return read.backup;
  };

  it('replaces settings, subscriptions and payments', async () => {
    const backup = await backupOf({
      [SUBSCRIPTIONS_STORAGE_KEY]: data([spotify]),
      [SETTINGS_STORAGE_KEY]: settingsData(MINE),
    });
    const { deps, memory, subscriptions, settings } = await setup({
      [SUBSCRIPTIONS_STORAGE_KEY]: data([netflix], [paid]),
    });
    await importBackup(deps, backup);

    expect(subscriptions.getState()).toMatchObject({ subscriptions: [spotify], payments: [] });
    expect(settings.getState().settings).toEqual(MINE);
    const [snapshot] = (await readSnapshotSlots(memory)).flatMap((s) =>
      s.snapshot ? [s.snapshot] : [],
    );
    expect(snapshot?.data).toBe(data([netflix], [paid]));
  });

  it('puts the settings back when the data can’t be written', async () => {
    const backup = await backupOf({
      [SUBSCRIPTIONS_STORAGE_KEY]: data([spotify]),
      [SETTINGS_STORAGE_KEY]: settingsData(MINE),
    });
    const before = {
      [SUBSCRIPTIONS_STORAGE_KEY]: data([netflix], [paid]),
      [SETTINGS_STORAGE_KEY]: settingsData({ ...DEFAULTS, theme: 'light' }),
    };
    const { deps, memory, subscriptions, settings } = await setup(before, (storage) => ({
      ...storage,
      setItem: (key, value) =>
        key === SUBSCRIPTIONS_STORAGE_KEY
          ? Promise.reject(new Error('disk full'))
          : storage.setItem(key, value),
    }));

    const error = await importBackup(deps, backup).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ImportFailedError);
    expect((error as ImportFailedError).restored).toBe(true);
    expect(memory.snapshot()[SUBSCRIPTIONS_STORAGE_KEY]).toBe(before[SUBSCRIPTIONS_STORAGE_KEY]);
    expect(memory.snapshot()[SETTINGS_STORAGE_KEY]).toBe(before[SETTINGS_STORAGE_KEY]);
    expect(settings.getState().settings.theme).toBe('light');
    expect(subscriptions.getState()).toMatchObject({ subscriptions: [netflix], payments: [paid] });
  });

  it('changes nothing when the settings can’t be replaced', async () => {
    const backup = await backupOf({
      [SUBSCRIPTIONS_STORAGE_KEY]: data([spotify]),
      [SETTINGS_STORAGE_KEY]: settingsData(MINE),
    });
    const before = {
      [SUBSCRIPTIONS_STORAGE_KEY]: data([netflix], [paid]),
      [SETTINGS_STORAGE_KEY]: settingsData({ ...DEFAULTS, theme: 'light' }),
    };
    const { deps, memory, subscriptions, settings } = await setup(before, (storage) => ({
      ...storage,
      setItem: (key, value) =>
        key === SETTINGS_STORAGE_KEY
          ? Promise.reject(new Error('disk full'))
          : storage.setItem(key, value),
    }));

    const error = await importBackup(deps, backup).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ImportFailedError);
    expect((error as ImportFailedError).restored).toBe(true);
    expect(((error as ImportFailedError).reason as Error).message).toBe('disk full');
    expect(memory.snapshot()).toEqual(before);
    expect(settings.getState().settings.theme).toBe('light');
    expect(subscriptions.getState()).toMatchObject({ subscriptions: [netflix], payments: [paid] });
  });

  it('reports when the settings could not be put back', async () => {
    const backup = await backupOf({ [SUBSCRIPTIONS_STORAGE_KEY]: data([spotify]) });
    let writes = 0;
    const { deps } = await setup({}, (storage) => ({
      ...storage,
      setItem: (key, value) => {
        if (key === SUBSCRIPTIONS_STORAGE_KEY) return Promise.reject(new Error('disk full'));
        writes += 1;
        return writes > 1 ? Promise.reject(new Error('disk full')) : storage.setItem(key, value);
      },
      // Undoing a replace on a fresh install removes the settings key.
      removeItem: () => Promise.reject(new Error('io')),
    }));
    const error = await importBackup(deps, backup).catch((e: unknown) => e);
    expect((error as ImportFailedError).restored).toBe(false);
  });

  it('stops before changing anything when the current data can’t be kept as a copy', async () => {
    const backup = await backupOf({
      [SUBSCRIPTIONS_STORAGE_KEY]: data([spotify]),
      [SETTINGS_STORAGE_KEY]: settingsData(MINE),
    });
    const before = {
      [SUBSCRIPTIONS_STORAGE_KEY]: data([netflix], [paid]),
      [SETTINGS_STORAGE_KEY]: settingsData({ ...DEFAULTS, theme: 'light' }),
    };
    const { deps, memory, settings } = await setup(before, (storage) => ({
      ...storage,
      setItem: (key, value) =>
        IMPORT_SNAPSHOT_KEYS.includes(key)
          ? Promise.reject(new Error('disk full'))
          : storage.setItem(key, value),
    }));
    const error = await importBackup(deps, backup).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ImportFailedError);
    expect((error as ImportFailedError).restored).toBe(true);
    expect(((error as ImportFailedError).reason as Error).message).toMatch(/nothing was imported/);
    expect(memory.snapshot()).toEqual(before);
    expect(settings.getState().settings.theme).toBe('light');
  });

  it('rejects invalid files without changing anything', () => {
    expect(readBackup('{}', NOW)).toEqual({
      kind: 'rejected',
      message: 'This file isn’t a SubTrack backup.',
    });
    const withOrphan = JSON.stringify({
      format: 'subtrack-backup',
      formatVersion: 1,
      settings: { version: 1, settings: DEFAULTS },
      data: { version: 3, subscriptions: [], payments: [paid] },
    });
    expect(readBackup(withOrphan, NOW)).toEqual({
      kind: 'rejected',
      message: 'This backup contains 1 payment without its subscription.',
    });
  });
});

describe('clear all data', () => {
  const everything = {
    [SUBSCRIPTIONS_STORAGE_KEY]: data([netflix], [paid]),
    [SUBSCRIPTIONS_BACKUP_KEY]: 'damaged',
    'subtrack/subscriptions/backup-v1': 'v1',
    'subtrack/subscriptions/backup-v2': 'v2',
    ...Object.fromEntries(IMPORT_SNAPSHOT_KEYS.map((key) => [key, 'snapshot'])),
    [LEGACY_IMPORT_BACKUP_KEY]: 'early-build copy',
    [SETTINGS_STORAGE_KEY]: settingsData(MINE),
    [SETTINGS_BACKUP_KEY]: 'damaged settings',
    [SETTINGS_NEWER_BACKUP_KEY]: 'newer settings',
    [EXCHANGE_RATES_STORAGE_KEY]: JSON.stringify({
      version: 1,
      tables: {
        INR: { observedOn: '2026-04-01', fetchedAt: NOW.toISOString(), rates: { USD: 0.012 } },
      },
    }),
    'other-app-key': 'kept',
  };

  it('deletes data, settings, recovery copies, exchange rates and reminders', async () => {
    const { deps, memory, subscriptions, settings, exchangeRates, clearNotifications } =
      await setup(everything);
    expect(exchangeRates.getState().cache.INR).toBeDefined();
    await clearAllData(deps);
    expect(memory.snapshot()).toEqual({ 'other-app-key': 'kept' });
    expect(subscriptions.getState()).toMatchObject({ subscriptions: [], payments: [] });
    expect(settings.getState().settings).toEqual(DEFAULTS);
    expect(exchangeRates.getState().cache).toEqual({});
    expect(clearNotifications).toHaveBeenCalledTimes(1);
  });

  it('keeps reminders while subscriptions couldn’t be deleted', async () => {
    const { deps, subscriptions, clearNotifications } = await setup(everything, (storage) => ({
      ...storage,
      removeItem: (key) =>
        key === SUBSCRIPTIONS_STORAGE_KEY
          ? Promise.reject(new Error('io'))
          : storage.removeItem(key),
    }));
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const error = await clearAllData(deps).catch((e: unknown) => e);
    warn.mockRestore();
    expect((error as ClearAllError).failed).toEqual(['subscriptions', 'notifications']);
    expect(clearNotifications).not.toHaveBeenCalled();
    expect(subscriptions.getState().subscriptions).toEqual([netflix]);
  });

  it('tries every step and reports exactly which failed; memory matches storage', async () => {
    const { deps, memory, subscriptions, settings } = await setup(everything, (storage) => ({
      ...storage,
      removeItem: (key) =>
        key === SETTINGS_STORAGE_KEY ? Promise.reject(new Error('io')) : storage.removeItem(key),
    }));
    jest.mocked(deps.clearNotifications).mockRejectedValueOnce(new Error('denied'));
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);

    const error = await clearAllData(deps).catch((e: unknown) => e);
    warn.mockRestore();
    expect(error).toBeInstanceOf(ClearAllError);
    expect((error as ClearAllError).failed).toEqual(['settings', 'notifications']);
    expect((error as Error).message).toBe(
      'Couldn’t delete: settings; scheduled payment reminders.',
    );
    // Subscriptions are gone; the settings that are still stored are still shown.
    expect(memory.snapshot()[SUBSCRIPTIONS_STORAGE_KEY]).toBeUndefined();
    expect(subscriptions.getState().subscriptions).toEqual([]);
    expect(settings.getState().settings).toEqual(MINE);
  });

  it('reports exchange rates it couldn’t delete', async () => {
    const { deps, memory } = await setup(everything, (storage) => ({
      ...storage,
      removeItem: (key) =>
        key === EXCHANGE_RATES_STORAGE_KEY
          ? Promise.reject(new Error('io'))
          : storage.removeItem(key),
    }));
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const error = await clearAllData(deps).catch((e: unknown) => e);
    warn.mockRestore();
    expect((error as ClearAllError).failed).toEqual(['exchangeRates']);
    expect((error as Error).message).toBe('Couldn’t delete: saved exchange rates.');
    expect(memory.snapshot()[SUBSCRIPTIONS_STORAGE_KEY]).toBeUndefined();
  });
});
