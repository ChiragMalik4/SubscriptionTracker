import { createStore, type StoreApi } from 'zustand/vanilla';

import {
  type LoadIssue,
  type SubscriptionRepository,
} from '@/data/subscriptions/subscriptionRepository';
import {
  type Subscription,
  type SubscriptionChanges,
  type SubscriptionInput,
} from '@/domain/subscription/subscription.types';

export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error';

export type SubscriptionState = {
  subscriptions: Subscription[];
  status: LoadStatus;
  /** Last load or mutation failure, for display. Cleared by the next successful action. */
  error: string | null;
  /** Recoverable problems found while loading (corrupt data was backed up). */
  loadIssues: LoadIssue[];

  /** Loads from the repository. Concurrent calls share one request. */
  hydrate(): Promise<void>;
  /** Mutations persist first, then update state; they reject (and set `error`) on failure. */
  addSubscription(input: SubscriptionInput): Promise<Subscription>;
  updateSubscription(id: string, changes: SubscriptionChanges): Promise<Subscription>;
  removeSubscription(id: string): Promise<void>;
  clearError(): void;
};

export type SubscriptionStore = StoreApi<SubscriptionState>;

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Creates the subscriptions store around a repository. Storage stays behind the repository;
 * UI reaches this store through `useSubscriptionStore`.
 */
export function createSubscriptionStore(repository: SubscriptionRepository): SubscriptionStore {
  let pendingHydration: Promise<void> | null = null;

  return createStore<SubscriptionState>()((set) => {
    async function mutate<T>(action: () => Promise<T>, apply: (result: T) => void): Promise<T> {
      try {
        const result = await action();
        apply(result);
        set({ error: null });
        return result;
      } catch (error) {
        set({ error: messageOf(error) });
        throw error;
      }
    }

    return {
      subscriptions: [],
      status: 'idle',
      error: null,
      loadIssues: [],

      hydrate() {
        pendingHydration ??= (async () => {
          set({ status: 'loading', error: null });
          try {
            const { subscriptions, issues } = await repository.load();
            set({ subscriptions, loadIssues: issues, status: 'ready' });
          } catch (error) {
            set({ status: 'error', error: messageOf(error) });
          } finally {
            pendingHydration = null;
          }
        })();
        return pendingHydration;
      },

      addSubscription: (input) =>
        mutate(
          () => repository.create(input),
          (created) => set((state) => ({ subscriptions: [...state.subscriptions, created] })),
        ),

      updateSubscription: (id, changes) =>
        mutate(
          () => repository.update(id, changes),
          (updated) =>
            set((state) => ({
              subscriptions: state.subscriptions.map((s) => (s.id === id ? updated : s)),
            })),
        ),

      removeSubscription: (id) =>
        mutate(
          () => repository.remove(id),
          () => set((state) => ({ subscriptions: state.subscriptions.filter((s) => s.id !== id) })),
        ),

      clearError: () => set({ error: null }),
    };
  });
}
