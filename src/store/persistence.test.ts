import { asyncKeyValueStorage } from '@/data/storage/asyncKeyValueStorage';
import {
  createSubscriptionRepository,
  SUBSCRIPTIONS_BACKUP_KEY,
  SUBSCRIPTIONS_STORAGE_KEY,
} from '@/data/subscriptions/subscriptionRepository';
import { buildSubscriptionInput } from '@/test/subscriptionFixtures';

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
});
