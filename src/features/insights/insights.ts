import { compareIsoDates, type IsoDate, monthBounds, periodsToDate } from '@/domain/date/isoDate';
import {
  type Conversion,
  type ConvertedTotal,
  convertTotals,
  sumByCurrency,
} from '@/domain/money/exchange';
import { type Payment } from '@/domain/payment/payment.types';
import { expectedPayments } from '@/domain/payment/paymentSchedule';
import { monthlyPaid, paidByCategory, paidInRange } from '@/domain/payment/paymentSpending';
import {
  type CategorySpend,
  type MonthlyCharges,
  totalChange,
} from '@/domain/subscription/spending';
import { type Subscription } from '@/domain/subscription/subscription.types';

/**
 * Insights date ranges, period-to-date: from the 1st of the first of N calendar months (ending
 * with the current month) up to today. The comparison period is the same span N months earlier,
 * its end clamped to shorter months (`periodsToDate`).
 */
export type InsightsRange = 'month' | 'quarter' | 'year';

export const INSIGHTS_RANGES: readonly { value: InsightsRange; label: string; months: number }[] = [
  { value: 'month', label: 'This month', months: 1 },
  { value: 'quarter', label: '3 months', months: 3 },
  { value: 'year', label: '12 months', months: 12 },
];

export type Period = { start: IsoDate; end: IsoDate };

export function rangeMonths(range: InsightsRange): number {
  return INSIGHTS_RANGES.find((r) => r.value === range)?.months ?? 1;
}

/** Months shown in the main chart: the range itself, with at least half a year of context. */
const MIN_CHART_MONTHS = 6;
export const TREND_MONTHS = 12;

/**
 * Every amount is in the display currency (`conversion.to`); amounts without a rate are listed in
 * each total's `unconverted`, never added.
 */
export type Insights = {
  months: number;
  current: Period;
  previous: Period;
  /** Successful payments in `current` / `previous`. Failed attempts never count. */
  total: ConvertedTotal;
  previousTotal: ConvertedTotal;
  /** Whole-percent change from `previousTotal`; null when nothing was paid then or either is partial. */
  change: number | null;
  /** Monthly paid totals for the main chart, ending with the current month. */
  chart: MonthlyCharges[];
  /** Paid in `current` by (snapshot) category; empty when nothing was paid. */
  categories: CategorySpend[];
  /** The last 12 months of payments. */
  trend: MonthlyCharges[];
  /**
   * Still expected by the end of this month — each active subscription's next unpaid occurrence
   * (overdue ones included) at its current price. Kept apart from what has been paid.
   */
  expected: ConvertedTotal & { count: number; overdueCount: number; by: IsoDate };
};

export function buildInsights(
  subscriptions: readonly Subscription[],
  payments: readonly Payment[],
  range: InsightsRange,
  today: IsoDate,
  conversion: Conversion,
): Insights {
  const months = rangeMonths(range);
  const { current, previous } = periodsToDate(today, months);
  const total = paidInRange(payments, current.start, current.end, conversion);
  const previousTotal = paidInRange(payments, previous.start, previous.end, conversion);

  const monthEnd = monthBounds(today).end;
  const dueThisMonth = expectedPayments(subscriptions, payments, today).filter(
    (entry) => compareIsoDates(entry.dueDate, monthEnd) <= 0,
  );

  return {
    months,
    current,
    previous,
    total,
    previousTotal,
    change: totalChange(total, previousTotal),
    chart: monthlyPaid(payments, today, Math.max(months, MIN_CHART_MONTHS), conversion),
    categories: paidByCategory(payments, current.start, current.end, conversion),
    trend: monthlyPaid(payments, today, TREND_MONTHS, conversion),
    expected: {
      ...convertTotals(sumByCurrency(dueThisMonth.map((entry) => entry.subscription)), conversion),
      count: dueThisMonth.length,
      overdueCount: dueThisMonth.filter((entry) => entry.overdue).length,
      by: monthEnd,
    },
  };
}
