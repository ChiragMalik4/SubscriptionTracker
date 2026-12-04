import { useEffect } from 'react';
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

/** Loads persisted subscriptions once when the app starts (call from the root layout). */
export function useHydrateSubscriptions(): void {
  useEffect(() => {
    if (subscriptionStore.getState().status === 'idle') {
      void subscriptionStore.getState().hydrate();
    }
  }, []);
}
