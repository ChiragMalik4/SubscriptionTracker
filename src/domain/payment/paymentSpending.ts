import {
  addMonths,
  compareIsoDates,
  type IsoDate,
  monthBounds,
  monthSpan,
} from '@/domain/date/isoDate';
import {
  addToTotals,
  type Conversion,
  type ConvertedTotal,
  convertTotals,
  type CurrencyTotals,
  sumByCurrency,
} from '@/domain/money/exchange';
import {
  type CategorySpend,
  type MonthlyCharges,
  rankCategories,
} from '@/domain/subscription/spending';
import { type SubscriptionCategory } from '@/domain/subscription/subscription';

import { compareNewestFirst, isPaid, paymentDate } from './payment';
import { type FailedPayment, type PaidPayment, type Payment } from './payment.types';

/**
 * Historical spending: only successful payments count, attributed to the date the money moved
 * (`paidOn`) with the amount, currency and category captured when they were recorded. Amounts are
 * summed per currency and converted once (`convertTotals`).
 */

function paidBetween(payments: readonly Payment[], from: IsoDate, to: IsoDate): PaidPayment[] {
  return payments.filter(
    (p): p is PaidPayment =>
      isPaid(p) && compareIsoDates(p.paidOn, from) >= 0 && compareIsoDates(p.paidOn, to) <= 0,
  );
}

/** Payment records in an inclusive range, split by outcome, each most recent first. */
export type PaymentRecords = { paid: PaidPayment[]; failed: FailedPayment[] };

/**
 * The payment records behind a period's history: successful payments by the date the money moved
 * (`paidOn`, never the due date) and failed attempts by `attemptedOn`, which never count as
 * spending. The same `paidOn` filter as `paidInRange`, so the records always match the totals.
 */
export function paymentsBetween(
  payments: readonly Payment[],
  from: IsoDate,
  to: IsoDate,
): PaymentRecords {
  const failed = payments.filter(
    (p): p is FailedPayment =>
      !isPaid(p) &&
      compareIsoDates(paymentDate(p), from) >= 0 &&
      compareIsoDates(paymentDate(p), to) <= 0,
  );
  return {
    paid: paidBetween(payments, from, to).sort(compareNewestFirst),
    failed: failed.sort(compareNewestFirst),
  };
}

/** Total successfully paid in the inclusive range. */
export function paidInRange(
  payments: readonly Payment[],
  from: IsoDate,
  to: IsoDate,
  conversion: Conversion,
): ConvertedTotal {
  return convertTotals(sumByCurrency(paidBetween(payments, from, to)), conversion);
}

/** Paid per calendar month for `months` months ending with the month of `date`, oldest first. */
export function monthlyPaid(
  payments: readonly Payment[],
  date: IsoDate,
  months: number,
  conversion: Conversion,
): MonthlyCharges[] {
  const { start } = monthSpan(date, months);
  return Array.from({ length: months }, (_, index) => {
    const bounds = monthBounds(addMonths(start, index));
    return {
      month: bounds.start,
      ...paidInRange(payments, bounds.start, bounds.end, conversion),
    };
  });
}

/** Paid in the range per (snapshot) category, largest first; `[]` when nothing was paid. */
export function paidByCategory(
  payments: readonly Payment[],
  from: IsoDate,
  to: IsoDate,
  conversion: Conversion,
): CategorySpend[] {
  const totals = new Map<SubscriptionCategory, CurrencyTotals>();
  for (const payment of paidBetween(payments, from, to)) {
    totals.set(
      payment.category,
      addToTotals(totals.get(payment.category) ?? {}, payment.currency, payment.amount),
    );
  }
  return rankCategories(totals, conversion);
}
