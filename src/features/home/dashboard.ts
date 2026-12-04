import { type IsoDate } from '@/domain/date/isoDate';
import { type MinorUnits } from '@/domain/money/money';
import {
  isActive,
  type MonthlyCharges,
  monthlyCharges,
  percentChange,
  recurringSpend,
  type UpcomingRenewal,
  upcomingRenewals,
} from '@/domain/subscription/spending';
import { type Subscription } from '@/domain/subscription/subscription.types';

export const TREND_MONTHS = 6;
export const UPCOMING_WINDOW_DAYS = 30;
export const UPCOMING_LIMIT = 5;

export type Dashboard = {
  activeCount: number;
  /** Normalised recurring spend (every cycle converted to a month / a year). */
  monthlySpend: MinorUnits;
  yearlySpend: MinorUnits;
  /**
   * Actual charges in the current calendar month (1st to last day, including charges still due
   * later this month) and in the previous calendar month. Not comparable with `monthlySpend`.
   */
  thisMonth: MonthlyCharges;
  lastMonth: MonthlyCharges;
  /** Whole-percent change of actual charges, last month → this month; null if last month was 0. */
  change: number | null;
  /** Actual charges for the last `TREND_MONTHS` calendar months, ending with this month. */
  trend: MonthlyCharges[];
  /** Active subscriptions renewing within `UPCOMING_WINDOW_DAYS`, soonest first, capped. */
  upcoming: UpcomingRenewal[];
};

export function buildDashboard(subscriptions: readonly Subscription[], today: IsoDate): Dashboard {
  const trend = monthlyCharges(subscriptions, today, TREND_MONTHS);
  // TREND_MONTHS ≥ 2, so both entries exist.
  const thisMonth = trend[trend.length - 1]!;
  const lastMonth = trend[trend.length - 2]!;

  return {
    activeCount: subscriptions.filter(isActive).length,
    monthlySpend: recurringSpend(subscriptions, 'month'),
    yearlySpend: recurringSpend(subscriptions, 'year'),
    thisMonth,
    lastMonth,
    change: percentChange(thisMonth.amount, lastMonth.amount),
    trend,
    upcoming: upcomingRenewals(subscriptions, today, UPCOMING_WINDOW_DAYS).slice(0, UPCOMING_LIMIT),
  };
}
