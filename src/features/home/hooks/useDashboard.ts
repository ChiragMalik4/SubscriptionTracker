import { useMemo } from 'react';

import { useToday } from '@/lib/hooks/useToday';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';

import { buildDashboard } from '../dashboard';

/** Dashboard figures from the store, recomputed only when records or the date change. */
export function useDashboard() {
  const subscriptions = useSubscriptionStore((s) => s.subscriptions);
  const payments = useSubscriptionStore((s) => s.payments);
  const today = useToday();
  return useMemo(
    () => buildDashboard(subscriptions, payments, today),
    [subscriptions, payments, today],
  );
}
