import { useMemo } from 'react';

import { paymentHistory } from '@/domain/payment/payment';
import { type Payment } from '@/domain/payment/payment.types';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';

/** All recorded payments, and one subscription's history (most recent first), memoised. */
export function usePayments(subscriptionId: string): {
  payments: Payment[];
  history: Payment[];
} {
  const payments = useSubscriptionStore((s) => s.payments);
  const history = useMemo(
    () => paymentHistory(payments, subscriptionId),
    [payments, subscriptionId],
  );
  return { payments, history };
}
