import { useMemo } from 'react';

import { useToday } from '@/lib/hooks/useToday';
import { useConversion } from '@/store/useExchangeRateStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';

import { buildInsights, type InsightsRange } from '../insights';

/** Insights for the selected range, recomputed only when inputs change. */
export function useInsights(range: InsightsRange) {
  const subscriptions = useSubscriptionStore((s) => s.subscriptions);
  const payments = useSubscriptionStore((s) => s.payments);
  const today = useToday();
  const { conversion } = useConversion();
  return useMemo(
    () => buildInsights(subscriptions, payments, range, today, conversion),
    [subscriptions, payments, range, today, conversion],
  );
}
