import {
  addMonths,
  compareIsoDates,
  type IsoDate,
  monthBounds,
  monthSpan,
} from '@/domain/date/isoDate';
import { type MinorUnits } from '@/domain/money/money';
import { type CategorySpend, type MonthlyCharges } from '@/domain/subscription/spending';
import {
  SUBSCRIPTION_CATEGORIES,
  type SubscriptionCategory,
} from '@/domain/subscription/subscription';

import { isPaid } from './payment';
import { type PaidPayment, type Payment } from './payment.types';

/**
 * Historical spending: only successful payments count, attributed to the date the money moved
 * (`paidOn`) with the amount and category captured when they were recorded.
 */

function paidBetween(payments: readonly Payment[], from: IsoDate, to: IsoDate): PaidPayment[] {
  return payments.filter(
    (p): p is PaidPayment =>
      isPaid(p) && compareIsoDates(p.paidOn, from) >= 0 && compareIsoDates(p.paidOn, to) <= 0,
  );
}

/** Total successfully paid in the inclusive range. */
export function paidInRange(payments: readonly Payment[], from: IsoDate, to: IsoDate): MinorUnits {
  return paidBetween(payments, from, to).reduce((sum, p) => sum + p.amount, 0);
}

/** Paid per calendar month for `months` months ending with the month of `date`, oldest first. */
export function monthlyPaid(
  payments: readonly Payment[],
  date: IsoDate,
  months: number,
): MonthlyCharges[] {
  const { start } = monthSpan(date, months);
  return Array.from({ length: months }, (_, index) => {
    const bounds = monthBounds(addMonths(start, index));
    return { month: bounds.start, amount: paidInRange(payments, bounds.start, bounds.end) };
  });
}

/** Paid in the range per (snapshot) category, largest first; `[]` when nothing was paid. */
export function paidByCategory(
  payments: readonly Payment[],
  from: IsoDate,
  to: IsoDate,
): CategorySpend[] {
  const totals = new Map<SubscriptionCategory, MinorUnits>();
  for (const payment of paidBetween(payments, from, to)) {
    totals.set(payment.category, (totals.get(payment.category) ?? 0) + payment.amount);
  }
  const total = [...totals.values()].reduce((sum, amount) => sum + amount, 0);
  if (total === 0) return [];

  return SUBSCRIPTION_CATEGORIES.map((category) => {
    const amount = totals.get(category) ?? 0;
    return { category, amount, share: amount / total };
  })
    .filter((entry) => entry.amount > 0)
    .sort((a, b) => b.amount - a.amount);
}
