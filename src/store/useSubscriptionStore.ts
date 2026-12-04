import { useStore } from 'zustand';

import { asyncKeyValueStorage } from '@/data/storage/asyncKeyValueStorage';
import { createSubscriptionRepository } from '@/data/subscriptions/subscriptionRepository';

import { createSubscriptionStore, type SubscriptionState } from './subscriptionStore';

/** The app's subscriptions store, persisted to device storage. */
export const subscriptionStore = createSubscriptionStore(
  createSubscriptionRepository(asyncKeyValueStorage),
);

/** Subscribe to a slice of subscription state, e.g. `useSubscriptionStore((s) => s.status)`. */
export function useSubscriptionStore<T>(selector: (state: SubscriptionState) => T): T {
  return useStore(subscriptionStore, selector);
}
