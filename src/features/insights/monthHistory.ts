import {
  addMonths,
  compareIsoDates,
  type IsoDate,
  monthBounds,
  periodsToDate,
} from '@/domain/date/isoDate';
import { type Conversion, type ConvertedTotal, convertAmount } from '@/domain/money/exchange';
import { type MinorUnits } from '@/domain/money/money';
import { earliestPaymentDate } from '@/domain/payment/payment';
import { type FailedPayment, type PaidPayment, type Payment } from '@/domain/payment/payment.types';
import { paidByCategory, paidInRange, paymentsBetween } from '@/domain/payment/paymentSpending';
import { type CategorySpend, totalChange } from '@/domain/subscription/spending';
import { type Subscription } from '@/domain/subscription/subscription.types';

import { type Expected, expectedThisMonth, type Period } from './insights';

/**
 * Monthly payment history for the Insights "Month" range: one calendar month, browsable back to
 * the month of the earliest recorded payment and never past the current month. Built only from
 * recorded payments — successful ones by `paidOn`, failed attempts by `attemptedOn` — never from
 * billing schedules. Each record keeps the name, category, amount and currency saved with it.
 */

/** A successful payment in the month, with its amount in the display currency (null: no rate). */
export type PaidRecord = {
  payment: PaidPayment;
  converted: MinorUnits | null;
  /** Whether the subscription is still loaded (cancelled counts): only then can it be opened. */
  subscriptionExists: boolean;
};

/** A failed attempt in the month: listed apart, never part of any total. */
export type FailedRecord = { payment: FailedPayment; subscriptionExists: boolean };

export type MonthHistory = {
  /** First day of the selected month. */
  month: IsoDate;
  isCurrent: boolean;
  previousMonth: IsoDate;
  nextMonth: IsoDate;
  /** False at the month of the earliest recorded payment (or with none). */
  canGoPrevious: boolean;
  /** False on the current month: future months are never shown. */
  canGoNext: boolean;
  /**
   * The current month runs to today and is compared with the same days last month (as before);
   * a past month is the whole month, compared with the whole previous month.
   */
  current: Period;
  previous: Period;
  total: ConvertedTotal;
  previousTotal: ConvertedTotal;
  change: number | null;
  categories: CategorySpend[];
  /** Most recent first. */
  paid: PaidRecord[];
  failed: FailedRecord[];
  /** Still expected by the end of the month — only for the current month. */
  expected: Expected | null;
};

/** The first day of today's month. */
export function currentMonth(today: IsoDate): IsoDate {
  return monthBounds(today).start;
}

/**
 * The month to show: `null` follows the current month (so it rolls over at midnight); a chosen
 * month is normalised to its 1st and never later than the current month.
 */
export function resolveMonth(selected: IsoDate | null, today: IsoDate): IsoDate {
  const current = currentMonth(today);
  if (selected === null) return current;
  const month = monthBounds(selected).start;
  return compareIsoDates(month, current) > 0 ? current : month;
}

/** What to store after navigating to `month`: the current month is stored as `null` (follow it). */
export function selectionFor(month: IsoDate, today: IsoDate): IsoDate | null {
  return resolveMonth(month, today) === currentMonth(today) ? null : month;
}

export function buildMonthHistory(
  subscriptions: readonly Subscription[],
  payments: readonly Payment[],
  selected: IsoDate | null,
  today: IsoDate,
  conversion: Conversion,
): MonthHistory {
  const month = resolveMonth(selected, today);
  const isCurrent = month === currentMonth(today);
  const { current, previous } = isCurrent
    ? periodsToDate(today, 1)
    : { current: monthBounds(month), previous: monthBounds(addMonths(month, -1)) };

  const earliest = earliestPaymentDate(payments);
  const total = paidInRange(payments, current.start, current.end, conversion);
  const previousTotal = paidInRange(payments, previous.start, previous.end, conversion);
  const records = paymentsBetween(payments, current.start, current.end);
  const loaded = new Set(subscriptions.map((subscription) => subscription.id));

  return {
    month,
    isCurrent,
    previousMonth: addMonths(month, -1),
    nextMonth: addMonths(month, 1),
    canGoPrevious: earliest !== null && compareIsoDates(month, monthBounds(earliest).start) > 0,
    canGoNext: !isCurrent,
    current,
    previous,
    total,
    previousTotal,
    change: totalChange(total, previousTotal),
    categories: paidByCategory(payments, current.start, current.end, conversion),
    paid: records.paid.map((payment) => ({
      payment,
      converted: convertAmount(payment.amount, payment.currency, conversion),
      subscriptionExists: loaded.has(payment.subscriptionId),
    })),
    failed: records.failed.map((payment) => ({
      payment,
      subscriptionExists: loaded.has(payment.subscriptionId),
    })),
    expected: isCurrent ? expectedThisMonth(subscriptions, payments, today, conversion) : null,
  };
}
