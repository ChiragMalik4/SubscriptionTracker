import { useMemo } from 'react';

import { type IsoDate } from '@/domain/date/isoDate';
import { useToday } from '@/lib/hooks/useToday';
import { useConversion } from '@/store/useExchangeRateStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';

import { buildMonthHistory, type MonthHistory } from '../monthHistory';

/**
 * Payment history for the selected month (`null`: the current month), recomputed only when inputs
 * change, with the `today` it was built for — callers navigate with that same date.
 */
export function useMonthHistory(selected: IsoDate | null): {
  history: MonthHistory;
  today: IsoDate;
} {
  const subscriptions = useSubscriptionStore((s) => s.subscriptions);
  const payments = useSubscriptionStore((s) => s.payments);
  const today = useToday();
  const { conversion } = useConversion();
  const history = useMemo(
    () => buildMonthHistory(subscriptions, payments, selected, today, conversion),
    [subscriptions, payments, selected, today, conversion],
  );
  return { history, today };
}
