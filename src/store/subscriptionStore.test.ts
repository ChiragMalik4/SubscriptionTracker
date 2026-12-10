import { createMemoryKeyValueStorage } from '@/data/storage/memoryKeyValueStorage';
import {
  createSubscriptionRepository,
  SUBSCRIPTIONS_STORAGE_KEY,
  type SubscriptionRepository,
} from '@/data/subscriptions/subscriptionRepository';
import { buildFailedPayment, buildPaidPayment, buildPaymentDraft } from '@/test/paymentFixtures';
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

const stored = (subscriptions: unknown[], payments: unknown[] = []) => ({
  [SUBSCRIPTIONS_STORAGE_KEY]: JSON.stringify({
    version: 4,
    subscriptions,
    payments,
    removedSubscriptionIds: [],
  }),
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

describe('subscription store — payments', () => {
  it('loads persisted payments', async () => {
    const payment = buildPaidPayment();
    const { store } = setup(stored([buildSubscription()], [payment]));
    await store.getState().hydrate();
    expect(store.getState().payments).toEqual([payment]);
  });

  it('adds a subscription with its initial payment', async () => {
    const { store, repository } = setup();
    await store.getState().hydrate();
    const created = await store.getState().addSubscription(buildSubscriptionInput(), {
      status: 'paid',
      paidOn: '2026-03-07',
      amount: 64900,
    });

    expect(store.getState().subscriptions).toEqual([created]);
    expect(store.getState().payments).toEqual([
      expect.objectContaining({
        subscriptionId: created.id,
        dueDate: '2026-03-07',
        status: 'paid',
      }),
    ]);
    expect((await repository.load()).payments).toEqual(store.getState().payments);
  });

  it('adds a subscription without a payment when it is not paid yet', async () => {
    const { store } = setup();
    await store.getState().hydrate();
    await store.getState().addSubscription(buildSubscriptionInput(), null);
    expect(store.getState().subscriptions).toHaveLength(1);
    expect(store.getState().payments).toEqual([]);
  });

  it('records and removes payments', async () => {
    const { store, repository } = setup(stored([buildSubscription()]));
    await store.getState().hydrate();

    const payment = await store.getState().recordPayment('sub-1', buildPaymentDraft());
    expect(store.getState().payments).toEqual([payment]);

    await store.getState().removePayment(payment.id);
    expect(store.getState().payments).toEqual([]);
    expect((await repository.load()).payments).toEqual([]);
  });

  it('rejects a duplicate payment, keeping state and recording the error', async () => {
    const { store } = setup(stored([buildSubscription()]));
    await store.getState().hydrate();
    await store.getState().recordPayment('sub-1', buildPaymentDraft());

    await expect(store.getState().recordPayment('sub-1', buildPaymentDraft())).rejects.toThrow(
      /already recorded/,
    );
    expect(store.getState().payments).toHaveLength(1);
    expect(store.getState().error).toMatch(/already recorded/);
  });

  it("removes a deleted subscription's paid and failed payments from state and storage", async () => {
    const other = buildPaidPayment({ id: 'other', subscriptionId: 'sub-2' });
    const { store, repository } = setup(
      stored(
        [buildSubscription(), buildSubscription({ id: 'sub-2' })],
        [buildPaidPayment({ id: 'paid' }), buildFailedPayment({ id: 'failed' }), other],
      ),
    );
    await store.getState().hydrate();

    await store.getState().removeSubscription('sub-1');

    expect(store.getState().payments).toEqual([other]);
    expect((await repository.load()).payments).toEqual([other]);
  });

  it('keeps payments when a subscription is cancelled', async () => {
    const payment = buildPaidPayment();
    const { store } = setup(stored([buildSubscription()], [payment]));
    await store.getState().hydrate();
    await store.getState().updateSubscription('sub-1', { status: 'cancelled' });
    expect(store.getState().payments).toEqual([payment]);
  });

  it('leaves subscription and payments in state when deletion fails to persist', async () => {
    const payment = buildPaidPayment();
    const { store, repository } = setup(stored([buildSubscription()], [payment]));
    await store.getState().hydrate();
    jest.spyOn(repository, 'remove').mockRejectedValue(new Error('Disk full'));

    await expect(store.getState().removeSubscription('sub-1')).rejects.toThrow('Disk full');

    expect(store.getState().subscriptions.map((s) => s.id)).toEqual(['sub-1']);
    expect(store.getState().payments).toEqual([payment]);
    expect(store.getState().error).toBe('Disk full');
  });

  it('removes a cancelled subscription from the list but keeps its payments in state', async () => {
    const history = [buildPaidPayment({ id: 'paid' }), buildFailedPayment({ id: 'failed' })];
    const other = buildSubscription({ id: 'sub-2' });
    const { store, repository } = setup(
      stored([buildSubscription({ status: 'cancelled' }), other], history),
    );
    await store.getState().hydrate();

    await store.getState().removeFromList('sub-1');

    expect(store.getState().subscriptions).toEqual([other]);
    expect(store.getState().payments).toEqual(history);
    expect(await repository.load()).toMatchObject({ subscriptions: [other], payments: history });
  });

  it('keeps an active subscription in the list and reports why', async () => {
    const { store } = setup(stored([buildSubscription()], [buildPaidPayment()]));
    await store.getState().hydrate();
    await expect(store.getState().removeFromList('sub-1')).rejects.toThrow(
      'Only a cancelled subscription can be removed from the list.',
    );
    expect(store.getState().subscriptions.map((s) => s.id)).toEqual(['sub-1']);
    expect(store.getState().error).toBe(
      'Only a cancelled subscription can be removed from the list.',
    );
  });
});
