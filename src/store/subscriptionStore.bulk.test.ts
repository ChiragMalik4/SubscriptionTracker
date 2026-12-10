import { type KeyValueStorage } from '@/data/storage/keyValueStorage';
import { createMemoryKeyValueStorage } from '@/data/storage/memoryKeyValueStorage';
import {
  createSubscriptionRepository,
  SUBSCRIPTIONS_STORAGE_KEY,
} from '@/data/subscriptions/subscriptionRepository';
import { IMPORT_SNAPSHOT_KEYS } from '@/data/subscriptions/importSnapshots';
import { buildPaidPayment } from '@/test/paymentFixtures';
import { buildSubscription } from '@/test/subscriptionFixtures';

import { createSubscriptionStore } from './subscriptionStore';

const NOW = new Date('2026-04-01T10:00:00.000Z');
const netflix = buildSubscription({ id: 'n', name: 'Netflix' });
const spotify = buildSubscription({ id: 's', name: 'Spotify' });
const paid = buildPaidPayment({ id: 'p', subscriptionId: 'n' });
const stored = JSON.stringify({
  version: 4,
  subscriptions: [netflix],
  payments: [paid],
  removedSubscriptionIds: [],
});

async function setup(storage: KeyValueStorage) {
  const store = createSubscriptionStore(createSubscriptionRepository(storage, { now: () => NOW }));
  await store.getState().hydrate();
  return store;
}

describe('subscription store — import and clear', () => {
  it('replaces everything and survives a restart', async () => {
    const storage = createMemoryKeyValueStorage({ [SUBSCRIPTIONS_STORAGE_KEY]: stored });
    const store = await setup(storage);
    await store
      .getState()
      .replaceAll({ subscriptions: [spotify], payments: [], removedSubscriptionIds: [] });
    expect(store.getState()).toMatchObject({ subscriptions: [spotify], payments: [] });

    const restarted = await setup(storage);
    expect(restarted.getState()).toMatchObject({ subscriptions: [spotify], payments: [] });
  });

  it('keeps existing data in storage and memory when an import fails', async () => {
    const storage = createMemoryKeyValueStorage({ [SUBSCRIPTIONS_STORAGE_KEY]: stored });
    const store = await setup(storage);
    await expect(
      store
        .getState()
        .replaceAll({ subscriptions: [], payments: [paid], removedSubscriptionIds: [] }),
    ).rejects.toThrow(/can’t be imported/);
    expect(store.getState()).toMatchObject({
      status: 'ready',
      subscriptions: [netflix],
      payments: [paid],
    });
    expect(await storage.getItem(SUBSCRIPTIONS_STORAGE_KEY)).toBe(stored);
    for (const key of IMPORT_SNAPSHOT_KEYS) expect(await storage.getItem(key)).toBeNull();
  });

  it('clears everything', async () => {
    const storage = createMemoryKeyValueStorage({ [SUBSCRIPTIONS_STORAGE_KEY]: stored });
    const store = await setup(storage);
    await store.getState().clearAll();
    expect(store.getState()).toMatchObject({ subscriptions: [], payments: [], status: 'ready' });
    expect(await storage.getItem(SUBSCRIPTIONS_STORAGE_KEY)).toBeNull();
  });

  it('reloads what is left when clearing fails part-way', async () => {
    const memory = createMemoryKeyValueStorage({ [SUBSCRIPTIONS_STORAGE_KEY]: stored });
    const failing: KeyValueStorage = {
      ...memory,
      removeItem: () => Promise.reject(new Error('io')),
    };
    const store = await setup(failing);
    await expect(store.getState().clearAll()).rejects.toThrow(/couldn’t be deleted/);
    // Nothing was removed, so the data is still shown.
    expect(store.getState()).toMatchObject({ subscriptions: [netflix], payments: [paid] });
  });
});
