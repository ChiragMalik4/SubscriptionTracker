import { asyncKeyValueStorage } from '@/data/storage/asyncKeyValueStorage';
import {
  createSubscriptionRepository,
  migrationBackupKey,
  SUBSCRIPTIONS_BACKUP_KEY,
  SUBSCRIPTIONS_STORAGE_KEY,
} from '@/data/subscriptions/subscriptionRepository';
import { buildSubscription, buildSubscriptionInput } from '@/test/subscriptionFixtures';

import { createSubscriptionStore } from './subscriptionStore';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

/** A fresh store + repository over the same device storage, as after an app restart. */
function launchApp() {
  return createSubscriptionStore(createSubscriptionRepository(asyncKeyValueStorage));
}

beforeEach(async () => {
  await asyncKeyValueStorage.removeItem(SUBSCRIPTIONS_STORAGE_KEY);
  await asyncKeyValueStorage.removeItem(SUBSCRIPTIONS_BACKUP_KEY);
  await asyncKeyValueStorage.removeItem(migrationBackupKey(1));
});

describe('persistence across app restarts', () => {
  it('keeps created, edited and deleted subscriptions after relaunch', async () => {
    const first = launchApp();
    await first.getState().hydrate();
    const netflix = await first.getState().addSubscription(buildSubscriptionInput());
    const spotify = await first
      .getState()
      .addSubscription(buildSubscriptionInput({ name: 'Spotify', amount: 11900 }));
    await first.getState().updateSubscription(netflix.id, { amount: 79900, notes: 'Premium' });
    await first.getState().removeSubscription(spotify.id);

    const second = launchApp();
    await second.getState().hydrate();

    expect(second.getState().status).toBe('ready');
    expect(second.getState().subscriptions).toEqual([
      expect.objectContaining({ id: netflix.id, name: 'Netflix', amount: 79900, notes: 'Premium' }),
    ]);
  });

  it('clears notes when an edit submits an empty string', async () => {
    const first = launchApp();
    await first.getState().hydrate();
    const created = await first
      .getState()
      .addSubscription(buildSubscriptionInput({ notes: 'Old note' }));
    await first.getState().updateSubscription(created.id, { notes: '' });

    const second = launchApp();
    await second.getState().hydrate();
    expect(second.getState().subscriptions[0]).not.toHaveProperty('notes');
  });

  it('keeps payment history after relaunch for a repriced, cancelled subscription', async () => {
    const first = launchApp();
    await first.getState().hydrate();
    const netflix = await first
      .getState()
      .addSubscription(buildSubscriptionInput({ anchorDate: '2026-01-07' }), {
        status: 'paid',
        paidOn: '2026-01-07',
        amount: 64900,
      });
    await first.getState().updateSubscription(netflix.id, { amount: 79900, status: 'cancelled' });

    const second = launchApp();
    await second.getState().hydrate();
    expect(second.getState().payments).toEqual([
      expect.objectContaining({ subscriptionId: netflix.id, amount: 64900, status: 'paid' }),
    ]);
  });

  it('keeps a cancellation and every paid and failed payment, unchanged, after relaunch', async () => {
    const first = launchApp();
    await first.getState().hydrate();
    const netflix = await first
      .getState()
      .addSubscription(buildSubscriptionInput({ anchorDate: '2026-01-07' }));
    const spotify = await first
      .getState()
      .addSubscription(buildSubscriptionInput({ name: 'Spotify', anchorDate: '2026-01-07' }));
    await first.getState().recordPayment(netflix.id, {
      dueDate: '2026-01-07',
      amount: 64900,
      status: 'paid',
      paidOn: '2026-01-07',
    });
    await first.getState().recordPayment(netflix.id, {
      dueDate: '2026-02-07',
      amount: 64900,
      status: 'failed',
      attemptedOn: '2026-02-07',
    });
    const paymentsBefore = first.getState().payments;
    await first.getState().updateSubscription(netflix.id, { status: 'cancelled' });

    const second = launchApp();
    await second.getState().hydrate();
    expect(second.getState().subscriptions).toEqual([
      expect.objectContaining({ id: netflix.id, status: 'cancelled' }),
      expect.objectContaining({ id: spotify.id, status: 'active' }),
    ]);
    expect(second.getState().payments).toEqual(paymentsBefore);
    expect(second.getState().payments.map((p) => p.status)).toEqual(['paid', 'failed']);
  });

  it("deletes a subscription's payment history for good: still gone after relaunch", async () => {
    const first = launchApp();
    await first.getState().hydrate();
    const paidJan = { status: 'paid', paidOn: '2026-01-07', amount: 64900 } as const;
    const netflix = await first
      .getState()
      .addSubscription(buildSubscriptionInput({ anchorDate: '2026-01-07' }), paidJan);
    const spotify = await first
      .getState()
      .addSubscription(
        buildSubscriptionInput({ name: 'Spotify', anchorDate: '2026-01-07' }),
        paidJan,
      );
    await first.getState().removeSubscription(netflix.id);

    const second = launchApp();
    await second.getState().hydrate();
    expect(second.getState().subscriptions.map((s) => s.id)).toEqual([spotify.id]);
    expect(second.getState().payments.map((p) => p.subscriptionId)).toEqual([spotify.id]);
  });

  it("keeps a removed subscription's payment history after relaunch, and Insights can read it", async () => {
    const first = launchApp();
    await first.getState().hydrate();
    const paidJan = { status: 'paid', paidOn: '2026-01-07', amount: 64900 } as const;
    const netflix = await first
      .getState()
      .addSubscription(buildSubscriptionInput({ anchorDate: '2026-01-07' }), paidJan);
    await first.getState().updateSubscription(netflix.id, { status: 'cancelled' });
    await first.getState().removeFromList(netflix.id);
    const history = first.getState().payments;

    const second = launchApp();
    await second.getState().hydrate();
    expect(second.getState().subscriptions).toEqual([]);
    expect(second.getState().payments).toEqual(history);
    expect(history).toEqual([
      expect.objectContaining({
        subscriptionId: netflix.id,
        subscriptionName: 'Netflix',
        amount: 64900,
      }),
    ]);
  });

  it('upgrades saved v1 data on launch and keeps every subscription', async () => {
    const {
      paymentsTrackedFrom: _omitted,
      currency: _none,
      ...v1
    } = buildSubscription({
      id: 'old',
    });
    const raw = JSON.stringify({ version: 1, subscriptions: [v1] });
    await asyncKeyValueStorage.setItem(SUBSCRIPTIONS_STORAGE_KEY, raw);

    const app = launchApp();
    await app.getState().hydrate();
    expect(app.getState()).toMatchObject({ status: 'ready', payments: [], loadIssues: [] });
    expect(app.getState().subscriptions).toEqual([
      { ...v1, paymentsTrackedFrom: expect.any(String), currency: 'INR' },
    ]);
    expect(await asyncKeyValueStorage.getItem(migrationBackupKey(1))).toBe(raw);
    expect(
      JSON.parse((await asyncKeyValueStorage.getItem(SUBSCRIPTIONS_STORAGE_KEY))!),
    ).toMatchObject({
      version: 4,
    });
  });
});
