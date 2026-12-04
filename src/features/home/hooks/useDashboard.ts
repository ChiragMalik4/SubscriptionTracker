import { useMemo } from 'react';

import { useToday } from '@/lib/hooks/useToday';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';

import { buildDashboard } from '../dashboard';

/** Dashboard figures from the store, recomputed only when subscriptions or the date change. */
export function useDashboard() {
  const subscriptions = useSubscriptionStore((s) => s.subscriptions);
  const today = useToday();
  return useMemo(() => buildDashboard(subscriptions, today), [subscriptions, today]);
}
