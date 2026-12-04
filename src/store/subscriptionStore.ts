import { createStore, type StoreApi } from 'zustand/vanilla';

import {
  type LoadIssue,
  type SubscriptionRepository,
} from '@/data/subscriptions/subscriptionRepository';
import {
  type InitialPaymentDraft,
  type Payment,
  type PaymentDraft,
} from '@/domain/payment/payment.types';
import {
  type Subscription,
  type SubscriptionChanges,
  type SubscriptionInput,
} from '@/domain/subscription/subscription.types';

export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error';

export type SubscriptionState = {
  subscriptions: Subscription[];
  /** Recorded payment attempts of the stored subscriptions. */
  payments: Payment[];
  status: LoadStatus;
  /** Last load or mutation failure, for display. Cleared by the next successful action. */
  error: string | null;
  /** Recoverable problems found while loading (corrupt data was backed up). */
  loadIssues: LoadIssue[];

  /** Loads from the repository. Concurrent calls share one request. */
  hydrate(): Promise<void>;
  /** Mutations persist first, then update state; they reject (and set `error`) on failure. */
  /** With `initialPayment`, the subscription and its first payment are saved atomically. */
  addSubscription(
    input: SubscriptionInput,
    initialPayment?: InitialPaymentDraft | null,
  ): Promise<Subscription>;
  updateSubscription(id: string, changes: SubscriptionChanges): Promise<Subscription>;
  /** Permanently deletes the subscription and its payment history (cancelling keeps it). */
  removeSubscription(id: string): Promise<void>;
  recordPayment(subscriptionId: string, draft: PaymentDraft): Promise<Payment>;
  removePayment(id: string): Promise<void>;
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
      payments: [],
      status: 'idle',
      error: null,
      loadIssues: [],

      hydrate() {
        pendingHydration ??= (async () => {
          set({ status: 'loading', error: null });
          try {
            const { subscriptions, payments, issues } = await repository.load();
            set({ subscriptions, payments, loadIssues: issues, status: 'ready' });
          } catch (error) {
            set({ status: 'error', error: messageOf(error) });
          } finally {
            pendingHydration = null;
          }
        })();
        return pendingHydration;
      },

      addSubscription: async (input, initialPayment = null) => {
        if (!initialPayment) {
          return mutate(
            () => repository.create(input),
            (created) => set((state) => ({ subscriptions: [...state.subscriptions, created] })),
          );
        }
        const { subscription } = await mutate(
          () => repository.createWithPayment(input, initialPayment),
          ({ subscription: created, payment }) =>
            set((state) => ({
              subscriptions: [...state.subscriptions, created],
              payments: [...state.payments, payment],
            })),
        );
        return subscription;
      },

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
          () =>
            set((state) => ({
              subscriptions: state.subscriptions.filter((s) => s.id !== id),
              payments: state.payments.filter((p) => p.subscriptionId !== id),
            })),
        ),

      recordPayment: (subscriptionId, draft) =>
        mutate(
          () => repository.recordPayment(subscriptionId, draft),
          (payment) => set((state) => ({ payments: [...state.payments, payment] })),
        ),

      removePayment: (id) =>
        mutate(
          () => repository.removePayment(id),
          () => set((state) => ({ payments: state.payments.filter((p) => p.id !== id) })),
        ),

      clearError: () => set({ error: null }),
    };
  });
}
