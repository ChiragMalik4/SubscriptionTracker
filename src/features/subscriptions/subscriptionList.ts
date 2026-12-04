import { type Payment } from '@/domain/payment/payment.types';
import { nextDueDate } from '@/domain/payment/paymentSchedule';
import { type SubscriptionStatus } from '@/domain/subscription/subscription';
import { type Subscription } from '@/domain/subscription/subscription.types';

export type StatusFilter = 'all' | SubscriptionStatus;

export const STATUS_FILTERS: readonly { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'cancelled', label: 'Cancelled' },
];

export function countByStatus(
  subscriptions: readonly Subscription[],
): Record<StatusFilter, number> {
  const active = subscriptions.filter((s) => s.status === 'active').length;
  return { all: subscriptions.length, active, cancelled: subscriptions.length - active };
}

/**
 * List order: active subscriptions by next due date — the next unpaid occurrence, so overdue ones
 * come first — then cancelled ones by name. Ties break on name so the order is stable. (User-selectable sorting arrives in Phase 5.)
 */
export function filterAndSortSubscriptions(
  subscriptions: readonly Subscription[],
  filter: StatusFilter,
  payments: readonly Payment[],
): Subscription[] {
  const visible =
    filter === 'all' ? [...subscriptions] : subscriptions.filter((s) => s.status === filter);
  const nextDate = (s: Subscription) => nextDueDate(s, payments) ?? '';

  return visible.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
    if (a.status === 'active') {
      const byDate = nextDate(a).localeCompare(nextDate(b));
      if (byDate !== 0) return byDate;
    }
    return a.name.localeCompare(b.name);
  });
}
