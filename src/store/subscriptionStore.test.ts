import { createMemoryKeyValueStorage } from '@/data/storage/memoryKeyValueStorage';
import {
  createSubscriptionRepository,
  SUBSCRIPTIONS_STORAGE_KEY,
  type SubscriptionRepository,
} from '@/data/subscriptions/subscriptionRepository';
import { buildSubscription, buildSubscriptionInput } from '@/test/subscriptionFixtures';

import { createSubscriptionStore } from './subscriptionStore';

const NOW = new Date('2026-04-01T10:00:00.000Z');

function setup(initial: Record<string, string> = {}) {
  const storage = createMemoryKeyValueStorage(initial);
  let counter = 0;
  const repository = createSubscriptionRepository(storage, {
    now: () => NOW,
    generateId: () => `id-${++counter}`,
  });
  const store = createSubscriptionStore(repository);
  return { store, repository, storage };
}

const stored = (subscriptions: unknown[]) => ({
  [SUBSCRIPTIONS_STORAGE_KEY]: JSON.stringify({ version: 1, subscriptions }),
});

describe('subscription store — hydration', () => {
  it('starts idle and empty', () => {
    const { store } = setup();
    expect(store.getState()).toMatchObject({ status: 'idle', subscriptions: [], error: null });
  });

  it('loads persisted subscriptions', async () => {
    const existing = buildSubscription();
    const { store } = setup(stored([existing]));

    const hydration = store.getState().hydrate();
    expect(store.getState().status).toBe('loading');
    await hydration;

    expect(store.getState()).toMatchObject({
      status: 'ready',
      subscriptions: [existing],
      loadIssues: [],
    });
  });

  it('surfaces recoverable load issues', async () => {
    const { store } = setup({ [SUBSCRIPTIONS_STORAGE_KEY]: '{corrupt' });
    await store.getState().hydrate();
    expect(store.getState()).toMatchObject({
      status: 'ready',
      subscriptions: [],
      loadIssues: [{ kind: 'corrupted' }],
    });
  });

  it('moves to error when loading fails', async () => {
    const failing = createSubscriptionStore({
      load: () => Promise.reject(new Error('disk unavailable')),
    } as unknown as SubscriptionRepository);
    await failing.getState().hydrate();
    expect(failing.getState()).toMatchObject({ status: 'error', error: 'disk unavailable' });
  });

  it('shares one load between concurrent hydrate calls', async () => {
    const { repository } = setup();
    const load = jest.spyOn(repository, 'load');
    const store = createSubscriptionStore(repository);
    await Promise.all([store.getState().hydrate(), store.getState().hydrate()]);
    expect(load).toHaveBeenCalledTimes(1);
  });
});

describe('subscription store — mutations go through the repository', () => {
  it('adds a subscription to state and storage', async () => {
    const { store, repository } = setup();
    await store.getState().hydrate();

    const created = await store.getState().addSubscription(buildSubscriptionInput());

    expect(store.getState().subscriptions).toEqual([created]);
    expect((await repository.load()).subscriptions).toEqual([created]);
  });

  it('updates a subscription in place', async () => {
    const { store, repository } = setup(
      stored([buildSubscription({ id: 'a' }), buildSubscription({ id: 'b' })]),
    );
    await store.getState().hydrate();

    const updated = await store.getState().updateSubscription('b', { amount: 1000 });

    expect(store.getState().subscriptions.map((s) => s.amount)).toEqual([64900, 1000]);
    expect(await repository.getById('b')).toEqual(updated);
  });

  it('removes a subscription', async () => {
    const { store, repository } = setup(
      stored([buildSubscription({ id: 'a' }), buildSubscription({ id: 'b' })]),
    );
    await store.getState().hydrate();

    await store.getState().removeSubscription('a');

    expect(store.getState().subscriptions.map((s) => s.id)).toEqual(['b']);
    expect((await repository.load()).subscriptions.map((s) => s.id)).toEqual(['b']);
  });

  it('leaves state untouched, records the error and rejects when persistence fails', async () => {
    const { store } = setup();
    await store.getState().hydrate();

    await expect(
      store.getState().addSubscription(buildSubscriptionInput({ amount: -1 })),
    ).rejects.toThrow(/Invalid subscription/);

    expect(store.getState().subscriptions).toEqual([]);
    expect(store.getState().error).toMatch(/amount/);
  });

  it('clears the error after a later success or explicitly', async () => {
    const { store } = setup();
    await store.getState().hydrate();
    await store
      .getState()
      .removeSubscription('missing')
      .catch(() => undefined);
    expect(store.getState().error).not.toBeNull();

    await store.getState().addSubscription(buildSubscriptionInput());
    expect(store.getState().error).toBeNull();

    await store
      .getState()
      .removeSubscription('missing')
      .catch(() => undefined);
    store.getState().clearError();
    expect(store.getState().error).toBeNull();
  });
});
