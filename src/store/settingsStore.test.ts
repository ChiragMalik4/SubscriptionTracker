import { createSettingsRepository, SETTINGS_STORAGE_KEY } from '@/data/settings/settingsRepository';
import { createMemoryKeyValueStorage } from '@/data/storage/memoryKeyValueStorage';
import { type KeyValueStorage } from '@/data/storage/keyValueStorage';
import { type AppSettings } from '@/domain/settings/settings';

import { createSettingsStore } from './settingsStore';

const DEFAULTS: AppSettings = { currency: 'INR', theme: 'system', reminderDaysBefore: 1 };

function setup(storage: KeyValueStorage = createMemoryKeyValueStorage()) {
  return createSettingsStore(createSettingsRepository(storage, DEFAULTS), DEFAULTS);
}

describe('settings store', () => {
  it('loads, updates and persists settings across restarts', async () => {
    const storage = createMemoryKeyValueStorage();
    const store = setup(storage);
    await store.getState().hydrate();
    expect(store.getState()).toMatchObject({ status: 'ready', settings: DEFAULTS, writable: true });

    await store.getState().update({ theme: 'dark' });
    await store.getState().update({ currency: 'EUR', reminderDaysBefore: null });

    const restarted = setup(storage);
    await restarted.getState().hydrate();
    expect(restarted.getState().settings).toEqual({
      currency: 'EUR',
      theme: 'dark',
      reminderDaysBefore: null,
    });
  });

  it('keeps memory unchanged when a save fails', async () => {
    const newer = JSON.stringify({ version: 9, settings: {} });
    const storage = createMemoryKeyValueStorage({ [SETTINGS_STORAGE_KEY]: newer });
    const store = setup(storage);
    await store.getState().hydrate();
    expect(store.getState()).toMatchObject({
      writable: false,
      issues: [{ kind: 'newer-version', version: 9 }],
    });

    await expect(store.getState().update({ theme: 'dark' })).rejects.toThrow(/newer version/);
    expect(store.getState().settings.theme).toBe('system');
    expect(store.getState().error).toMatch(/newer version/);
  });

  it('uses defaults without ever writing when storage can’t be read', async () => {
    const storage = createMemoryKeyValueStorage();
    const failing: KeyValueStorage = {
      ...storage,
      getItem: () => Promise.reject(new Error('disk')),
    };
    const store = setup(failing);
    await store.getState().hydrate();
    expect(store.getState()).toMatchObject({
      status: 'error',
      writable: false,
      settings: DEFAULTS,
    });
  });

  it('never saves defaults over settings it couldn’t read', async () => {
    const saved = JSON.stringify({
      version: 1,
      settings: { currency: 'USD', theme: 'dark', reminderDaysBefore: 7 },
    });
    const memory = createMemoryKeyValueStorage({ [SETTINGS_STORAGE_KEY]: saved });
    let failNextRead = true;
    const flaky: KeyValueStorage = {
      ...memory,
      getItem: (key) => {
        if (!failNextRead) return memory.getItem(key);
        failNextRead = false;
        return Promise.reject(new Error('io'));
      },
    };
    const store = setup(flaky);
    await store.getState().hydrate();
    await expect(store.getState().update({ theme: 'light' })).rejects.toThrow(/couldn’t be loaded/);
    expect(await memory.getItem(SETTINGS_STORAGE_KEY)).toBe(saved);
  });

  it('refuses changes before the settings have loaded', async () => {
    const storage = createMemoryKeyValueStorage();
    const store = setup(storage);
    await expect(store.getState().update({ theme: 'dark' })).rejects.toThrow(/still loading/);
    expect(await storage.getItem(SETTINGS_STORAGE_KEY)).toBeNull();
  });

  it('keeps both of two quick changes to different settings', async () => {
    const storage = createMemoryKeyValueStorage();
    const store = setup(storage);
    await store.getState().hydrate();
    await Promise.all([
      store.getState().update({ theme: 'dark' }),
      store.getState().update({ currency: 'USD' }),
    ]);
    expect(store.getState().settings).toMatchObject({ theme: 'dark', currency: 'USD' });
    const restarted = setup(storage);
    await restarted.getState().hydrate();
    expect(restarted.getState().settings).toMatchObject({ theme: 'dark', currency: 'USD' });
  });

  it('replaces settings and undoes the replacement', async () => {
    const storage = createMemoryKeyValueStorage();
    const store = setup(storage);
    await store.getState().hydrate();
    await store.getState().update({ theme: 'light' });

    const undo = await store.getState().replace({
      currency: 'USD',
      theme: 'dark',
      reminderDaysBefore: 7,
    });
    expect(store.getState().settings.currency).toBe('USD');

    await undo();
    expect(store.getState().settings).toEqual({ ...DEFAULTS, theme: 'light' });
    const restarted = setup(storage);
    await restarted.getState().hydrate();
    expect(restarted.getState().settings).toEqual({ ...DEFAULTS, theme: 'light' });
  });

  it('clears to the defaults', async () => {
    const storage = createMemoryKeyValueStorage();
    const store = setup(storage);
    await store.getState().hydrate();
    await store.getState().update({ theme: 'dark' });
    await store.getState().clear();
    expect(store.getState().settings).toEqual(DEFAULTS);
    expect(await storage.getItem(SETTINGS_STORAGE_KEY)).toBeNull();
  });
});
