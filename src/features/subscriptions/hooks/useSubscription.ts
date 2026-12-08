import { type Subscription } from '@/domain/subscription/subscription.types';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';

/**
 * One subscription by id (undefined if missing, or if the id is `null` — a malformed route
 * param), plus whether the store is still loading.
 */
export function useSubscription(id: string | null): {
  subscription: Subscription | undefined;
  isLoading: boolean;
} {
  const subscription = useSubscriptionStore((s) => s.subscriptions.find((sub) => sub.id === id));
  const isLoading = useSubscriptionStore((s) => s.status === 'idle' || s.status === 'loading');
  return { subscription, isLoading };
}
