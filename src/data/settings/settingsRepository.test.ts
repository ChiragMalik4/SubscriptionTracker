import { createMemoryKeyValueStorage } from '@/data/storage/memoryKeyValueStorage';
import { type AppSettings } from '@/domain/settings/settings';

import { type KeyValueStorage } from '@/data/storage/keyValueStorage';

import {
  ClearSettingsError,
  createSettingsRepository,
  SETTINGS_BACKUP_KEY,
  SETTINGS_NEWER_BACKUP_KEY,
  SETTINGS_STORAGE_KEY,
  SettingsReadOnlyError,
} from './settingsRepository';

const DEFAULTS: AppSettings = { currency: 'INR', theme: 'system', reminderDaysBefore: 1 };
const CUSTOM: AppSettings = { currency: 'USD', theme: 'dark', reminderDaysBefore: null };

const envelope = (settings: unknown, version = 1) => JSON.stringify({ version, settings });

function setup(initial: Record<string, string> = {}) {
  const storage = createMemoryKeyValueStorage(initial);
  return { storage, repository: createSettingsRepository(storage, DEFAULTS) };
}

describe('settings repository', () => {
  it('starts with defaults on a fresh install', async () => {
    const { repository } = setup();
    expect(await repository.load()).toEqual({ settings: DEFAULTS, issues: [], writable: true });
  });

  it('persists saved settings across repository instances', async () => {
    const { storage, repository } = setup();
    await repository.save(CUSTOM);
    expect(JSON.parse(storage.snapshot()[SETTINGS_STORAGE_KEY]!)).toEqual({
      version: 1,
      settings: CUSTOM,
    });
    const reloaded = createSettingsRepository(storage, DEFAULTS);
    expect((await reloaded.load()).settings).toEqual(CUSTOM);
  });

  it('rejects invalid settings before writing', async () => {
    const { storage, repository } = setup();
    await expect(
      repository.save({ ...CUSTOM, currency: 'JPY' } as unknown as AppSettings),
    ).rejects.toThrow();
    expect(storage.snapshot()[SETTINGS_STORAGE_KEY]).toBeUndefined();
  });

  it('keeps valid fields, defaults invalid ones and backs up the original', async () => {
    const raw = envelope({ currency: 'GBP', theme: 'sepia', reminderDaysBefore: 2 });
    const { storage, repository } = setup({ [SETTINGS_STORAGE_KEY]: raw });
    expect(await repository.load()).toEqual({
      settings: { currency: 'GBP', theme: 'system', reminderDaysBefore: 1 },
      issues: [{ kind: 'invalid-fields', fields: ['theme', 'reminderDaysBefore'] }],
      writable: true,
    });
    expect(storage.snapshot()[SETTINGS_BACKUP_KEY]).toBe(raw);
    // Loading alone never rewrites the stored value.
    expect(storage.snapshot()[SETTINGS_STORAGE_KEY]).toBe(raw);
  });

  it('backs up unreadable settings and uses defaults', async () => {
    const { storage, repository } = setup({ [SETTINGS_STORAGE_KEY]: '{not json' });
    expect(await repository.load()).toEqual({
      settings: DEFAULTS,
      issues: [{ kind: 'corrupted' }],
      writable: true,
    });
    expect(storage.snapshot()[SETTINGS_BACKUP_KEY]).toBe('{not json');

    await repository.save(CUSTOM);
    expect((await repository.load()).issues).toEqual([]);
    expect(storage.snapshot()[SETTINGS_BACKUP_KEY]).toBe('{not json');
  });

  describe('settings from a newer app version', () => {
    const newer = envelope({ currency: 'EUR', theme: 'dark', fontScale: 2 }, 2);

    it('are reported, not read, and never overwritten by saves', async () => {
      const { storage, repository } = setup({ [SETTINGS_STORAGE_KEY]: newer });
      expect(await repository.load()).toEqual({
        settings: DEFAULTS,
        issues: [{ kind: 'newer-version', version: 2 }],
        writable: false,
      });
      await expect(repository.save(CUSTOM)).rejects.toBeInstanceOf(SettingsReadOnlyError);
      expect(storage.snapshot()[SETTINGS_STORAGE_KEY]).toBe(newer);
    });

    it('are backed up before an explicit replace, and restored by its undo', async () => {
      const { storage, repository } = setup({ [SETTINGS_STORAGE_KEY]: newer });
      const restore = await repository.replace(CUSTOM);
      expect(storage.snapshot()[SETTINGS_NEWER_BACKUP_KEY]).toBe(newer);
      expect((await repository.load()).settings).toEqual(CUSTOM);

      await restore();
      expect(storage.snapshot()[SETTINGS_STORAGE_KEY]).toBe(newer);
    });
  });

  it('keeps damaged-settings and newer-settings copies apart, never overwriting each other', async () => {
    const damaged = envelope({ currency: 'GBP', theme: 'sepia', reminderDaysBefore: 1 });
    const newer = envelope({ currency: 'EUR' }, 2);
    const { storage, repository } = setup({ [SETTINGS_STORAGE_KEY]: damaged });
    await repository.load(); // damaged → damaged copy
    await storage.setItem(SETTINGS_STORAGE_KEY, newer); // e.g. a newer app version ran since
    await repository.replace(CUSTOM); // import over newer settings → newer copy

    expect(storage.snapshot()[SETTINGS_BACKUP_KEY]).toBe(damaged);
    expect(storage.snapshot()[SETTINGS_NEWER_BACKUP_KEY]).toBe(newer);
    expect(await repository.listRecoveryCopies()).toEqual([
      { kind: 'damaged-settings' },
      { kind: 'newer-settings' },
    ]);

    // A later import over damaged settings refreshes only the damaged copy.
    const damagedAgain = '{broken';
    await storage.setItem(SETTINGS_STORAGE_KEY, damagedAgain);
    await repository.replace(DEFAULTS);
    expect(storage.snapshot()[SETTINGS_BACKUP_KEY]).toBe(damagedAgain);
    expect(storage.snapshot()[SETTINGS_NEWER_BACKUP_KEY]).toBe(newer);
  });

  it('keeps no copy when it replaces healthy settings (an undo restores them exactly)', async () => {
    const { storage, repository } = setup({ [SETTINGS_STORAGE_KEY]: envelope(CUSTOM) });
    await repository.replace(DEFAULTS);
    expect(await repository.listRecoveryCopies()).toEqual([]);
    expect(storage.snapshot()[SETTINGS_BACKUP_KEY]).toBeUndefined();
  });

  it('keeps the existing copy and settings when backing up fails', async () => {
    const newer = envelope({}, 2);
    const memory = createMemoryKeyValueStorage({
      [SETTINGS_STORAGE_KEY]: newer,
      [SETTINGS_NEWER_BACKUP_KEY]: 'older newer copy',
    });
    const failing: KeyValueStorage = {
      ...memory,
      setItem: (key, value) =>
        key === SETTINGS_NEWER_BACKUP_KEY
          ? Promise.reject(new Error('disk full'))
          : memory.setItem(key, value),
    };
    const repository = createSettingsRepository(failing, DEFAULTS);
    await expect(repository.replace(CUSTOM)).rejects.toThrow('disk full');
    expect(memory.snapshot()).toEqual({
      [SETTINGS_STORAGE_KEY]: newer,
      [SETTINGS_NEWER_BACKUP_KEY]: 'older newer copy',
    });
  });

  it('undoes a replace on a fresh install by removing the settings', async () => {
    const { storage, repository } = setup();
    const restore = await repository.replace(CUSTOM);
    await restore();
    expect(storage.snapshot()[SETTINGS_STORAGE_KEY]).toBeUndefined();
  });

  it('clears the settings and both recovery copies', async () => {
    const { storage, repository } = setup({
      [SETTINGS_STORAGE_KEY]: envelope(CUSTOM),
      [SETTINGS_BACKUP_KEY]: 'old',
      [SETTINGS_NEWER_BACKUP_KEY]: 'newer',
      other: 'kept',
    });
    await repository.clear();
    expect(storage.snapshot()).toEqual({ other: 'kept' });
  });

  it('reports which copies are left when clearing fails part-way', async () => {
    const memory = createMemoryKeyValueStorage({
      [SETTINGS_STORAGE_KEY]: envelope(CUSTOM),
      [SETTINGS_BACKUP_KEY]: 'old',
      [SETTINGS_NEWER_BACKUP_KEY]: 'newer',
    });
    const failing: KeyValueStorage = {
      ...memory,
      removeItem: (key) =>
        key === SETTINGS_NEWER_BACKUP_KEY
          ? Promise.reject(new Error('io'))
          : memory.removeItem(key),
    };
    const error = await createSettingsRepository(failing, DEFAULTS)
      .clear()
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ClearSettingsError);
    expect((error as ClearSettingsError).remainingKeys).toEqual([SETTINGS_NEWER_BACKUP_KEY]);
    expect(memory.snapshot()).toEqual({ [SETTINGS_NEWER_BACKUP_KEY]: 'newer' });
  });

  it('keeps the copies when the settings themselves can’t be removed', async () => {
    const initial = {
      [SETTINGS_STORAGE_KEY]: envelope(CUSTOM),
      [SETTINGS_BACKUP_KEY]: 'old',
    };
    const memory = createMemoryKeyValueStorage(initial);
    const failing: KeyValueStorage = {
      ...memory,
      removeItem: (key) =>
        key === SETTINGS_STORAGE_KEY ? Promise.reject(new Error('io')) : memory.removeItem(key),
    };
    await expect(createSettingsRepository(failing, DEFAULTS).clear()).rejects.toBeInstanceOf(
      ClearSettingsError,
    );
    expect(memory.snapshot()).toEqual(initial);
  });
});
