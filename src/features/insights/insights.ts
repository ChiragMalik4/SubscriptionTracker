import { addMonths, type IsoDate, monthSpan } from '@/domain/date/isoDate';
import { type MinorUnits } from '@/domain/money/money';
import {
  type CategorySpend,
  chargesByCategory,
  chargesInRange,
  type MonthlyCharges,
  monthlyCharges,
  percentChange,
} from '@/domain/subscription/spending';
import { type Subscription } from '@/domain/subscription/subscription.types';

/**
 * Insights date ranges. Each is a whole number of calendar months ending with (and including) the
 * current month — from its 1st to its last day, so charges still due later this month count.
 * The comparison period is the same number of whole months immediately before it.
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

/** The selected period and the equivalent period immediately before it. */
export function rangePeriods(
  range: InsightsRange,
  today: IsoDate,
): { current: Period; previous: Period } {
  const months = rangeMonths(range);
  const current = monthSpan(today, months);
  return { current, previous: monthSpan(addMonths(current.start, -1), months) };
}

/** Months shown in the main chart: the range itself, with at least half a year of context. */
const MIN_CHART_MONTHS = 6;
export const TREND_MONTHS = 12;

export type Insights = {
  months: number;
  current: Period;
  previous: Period;
  /** Actual charges in `current` / `previous` (active subscriptions only). */
  total: MinorUnits;
  previousTotal: MinorUnits;
  /** Whole-percent change from `previousTotal`; null when nothing was charged then. */
  change: number | null;
  /** Monthly charges for the main chart, ending with the current month. */
  chart: MonthlyCharges[];
  /** Actual charges in `current` by category; empty when nothing was charged. */
  categories: CategorySpend[];
  /** The last 12 months of charges. */
  trend: MonthlyCharges[];
};

export function buildInsights(
  subscriptions: readonly Subscription[],
  range: InsightsRange,
  today: IsoDate,
): Insights {
  const months = rangeMonths(range);
  const { current, previous } = rangePeriods(range, today);
  const total = chargesInRange(subscriptions, current.start, current.end);
  const previousTotal = chargesInRange(subscriptions, previous.start, previous.end);

  return {
    months,
    current,
    previous,
    total,
    previousTotal,
    change: percentChange(total, previousTotal),
    chart: monthlyCharges(subscriptions, today, Math.max(months, MIN_CHART_MONTHS)),
    categories: chargesByCategory(subscriptions, current.start, current.end),
    trend: monthlyCharges(subscriptions, today, TREND_MONTHS),
  };
}
