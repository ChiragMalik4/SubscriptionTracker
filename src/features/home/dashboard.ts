import { type IsoDate, periodsToDate } from '@/domain/date/isoDate';
import { type Conversion, convertAmount, type ConvertedTotal } from '@/domain/money/exchange';
import { type MinorUnits } from '@/domain/money/money';
import { type Payment } from '@/domain/payment/payment.types';
import { type ExpectedPayment, expectedPayments } from '@/domain/payment/paymentSchedule';
import { monthlyPaid, paidInRange } from '@/domain/payment/paymentSpending';
import {
  isActive,
  type MonthlyCharges,
  recurringSpend,
  totalChange,
} from '@/domain/subscription/spending';
import { type Subscription } from '@/domain/subscription/subscription.types';

export const TREND_MONTHS = 6;
export const UPCOMING_WINDOW_DAYS = 30;
export const UPCOMING_LIMIT = 5;

export type PaidSpan = ConvertedTotal & { start: IsoDate; end: IsoDate };

/** An expected payment with its price in the display currency (null: no rate). */
export type UpcomingPayment = ExpectedPayment & { converted: MinorUnits | null };

/**
 * Every amount is in the display currency (`conversion.to`); amounts without a rate are listed in
 * each total's `unconverted`, never added.
 */
export type Dashboard = {
  activeCount: number;
  /** Normalised recurring spend (every cycle converted to a month / a year). */
  monthlySpend: ConvertedTotal;
  yearlySpend: ConvertedTotal;
  /**
   * Successful payments this month to date, and in the same span of last month (1st to the same
   * day, clamped). Recorded history — not comparable with `monthlySpend`.
   */
  thisMonth: PaidSpan;
  lastMonth: PaidSpan;
  /**
   * Whole-percent change, last month's span → this month's; null if last month's was 0 or either
   * total is partial (not every amount could be converted).
   */
  change: number | null;
  /** Successful payments per month for the last `TREND_MONTHS` months, ending with this month. */
  trend: MonthlyCharges[];
  /**
   * The next unpaid occurrence per active subscription that is overdue or due within
   * `UPCOMING_WINDOW_DAYS`, overdue first, capped. Expected — nothing here has been paid.
   */
  upcoming: UpcomingPayment[];
  overdueCount: number;
};

export function buildDashboard(
  subscriptions: readonly Subscription[],
  payments: readonly Payment[],
  today: IsoDate,
  conversion: Conversion,
): Dashboard {
  const { current, previous } = periodsToDate(today, 1);
  const thisMonth = {
    ...current,
    ...paidInRange(payments, current.start, current.end, conversion),
  };
  const lastMonth = {
    ...previous,
    ...paidInRange(payments, previous.start, previous.end, conversion),
  };
  const expected = expectedPayments(subscriptions, payments, today);

  return {
    activeCount: subscriptions.filter(isActive).length,
    monthlySpend: recurringSpend(subscriptions, 'month', conversion),
    yearlySpend: recurringSpend(subscriptions, 'year', conversion),
    thisMonth,
    lastMonth,
    change: totalChange(thisMonth, lastMonth),
    trend: monthlyPaid(payments, today, TREND_MONTHS, conversion),
    upcoming: expected
      .filter((entry) => entry.daysUntil <= UPCOMING_WINDOW_DAYS)
      .slice(0, UPCOMING_LIMIT)
      .map((entry) => ({
        ...entry,
        converted: convertAmount(
          entry.subscription.amount,
          entry.subscription.currency,
          conversion,
        ),
      })),
    overdueCount: expected.filter((entry) => entry.overdue).length,
  };
}
