import { type IsoDate, periodsToDate } from '@/domain/date/isoDate';
import { type MinorUnits } from '@/domain/money/money';
import { type Payment } from '@/domain/payment/payment.types';
import { type ExpectedPayment, expectedPayments } from '@/domain/payment/paymentSchedule';
import { monthlyPaid, paidInRange } from '@/domain/payment/paymentSpending';
import {
  isActive,
  type MonthlyCharges,
  percentChange,
  recurringSpend,
} from '@/domain/subscription/spending';
import { type Subscription } from '@/domain/subscription/subscription.types';

export const TREND_MONTHS = 6;
export const UPCOMING_WINDOW_DAYS = 30;
export const UPCOMING_LIMIT = 5;

export type PaidSpan = { start: IsoDate; end: IsoDate; amount: MinorUnits };

export type Dashboard = {
  activeCount: number;
  /** Normalised recurring spend (every cycle converted to a month / a year). */
  monthlySpend: MinorUnits;
  yearlySpend: MinorUnits;
  /**
   * Successful payments this month to date, and in the same span of last month (1st to the same
   * day, clamped). Recorded history — not comparable with `monthlySpend`.
   */
  thisMonth: PaidSpan;
  lastMonth: PaidSpan;
  /** Whole-percent change, last month's span → this month's; null if last month's was 0. */
  change: number | null;
  /** Successful payments per month for the last `TREND_MONTHS` months, ending with this month. */
  trend: MonthlyCharges[];
  /**
   * The next unpaid occurrence per active subscription that is overdue or due within
   * `UPCOMING_WINDOW_DAYS`, overdue first, capped. Expected — nothing here has been paid.
   */
  upcoming: ExpectedPayment[];
  overdueCount: number;
};

export function buildDashboard(
  subscriptions: readonly Subscription[],
  payments: readonly Payment[],
  today: IsoDate,
): Dashboard {
  const { current, previous } = periodsToDate(today, 1);
  const thisMonth = { ...current, amount: paidInRange(payments, current.start, current.end) };
  const lastMonth = { ...previous, amount: paidInRange(payments, previous.start, previous.end) };
  const expected = expectedPayments(subscriptions, payments, today);

  return {
    activeCount: subscriptions.filter(isActive).length,
    monthlySpend: recurringSpend(subscriptions, 'month'),
    yearlySpend: recurringSpend(subscriptions, 'year'),
    thisMonth,
    lastMonth,
    change: percentChange(thisMonth.amount, lastMonth.amount),
    trend: monthlyPaid(payments, today, TREND_MONTHS),
    upcoming: expected
      .filter((entry) => entry.daysUntil <= UPCOMING_WINDOW_DAYS)
      .slice(0, UPCOMING_LIMIT),
    overdueCount: expected.filter((entry) => entry.overdue).length,
  };
}
