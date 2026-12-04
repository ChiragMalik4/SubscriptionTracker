import { useMemo } from 'react';

import { useToday } from '@/lib/hooks/useToday';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';

import { buildInsights, type InsightsRange } from '../insights';

/** Insights for the selected range, recomputed only when inputs change. */
export function useInsights(range: InsightsRange) {
  const subscriptions = useSubscriptionStore((s) => s.subscriptions);
  const today = useToday();
  return useMemo(() => buildInsights(subscriptions, range, today), [subscriptions, range, today]);
}
