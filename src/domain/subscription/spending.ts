import {
  billingDatesInRange,
  type CostPeriod,
  nextBillingDate,
  yearlyCost,
} from '@/domain/billing/billing';
import {
  addDays,
  addMonths,
  daysBetween,
  type IsoDate,
  monthBounds,
  monthSpan,
} from '@/domain/date/isoDate';
import { type MinorUnits } from '@/domain/money/money';
import { SUBSCRIPTION_CATEGORIES, type SubscriptionCategory } from './subscription';
import { type Subscription } from './subscription.types';

/**
 * Spending rules. Only active subscriptions count; cancelled ones are history.
 * Totals are summed exactly (yearly cost is an integer) and rounded once at the end.
 */

export function isActive(subscription: Subscription): boolean {
  return subscription.status === 'active';
}

function totalYearly(subscriptions: readonly Subscription[]): MinorUnits {
  return subscriptions
    .filter(isActive)
    .reduce((sum, s) => sum + yearlyCost(s.amount, s.billingCycle), 0);
}

function toPeriod(yearlyTotal: MinorUnits, per: CostPeriod): MinorUnits {
  return per === 'year' ? yearlyTotal : Math.round(yearlyTotal / 12);
}

/** Normalised recurring spend of all active subscriptions, per month or per year. */
export function recurringSpend(
  subscriptions: readonly Subscription[],
  per: CostPeriod,
): MinorUnits {
  return toPeriod(totalYearly(subscriptions), per);
}

export type CategorySpend = {
  category: SubscriptionCategory;
  amount: MinorUnits;
  /** Fraction of the total, 0–1. */
  share: number;
};

/** Normalised spend per category (non-zero categories only), largest first. */
export function spendByCategory(
  subscriptions: readonly Subscription[],
  per: CostPeriod,
): CategorySpend[] {
  const active = subscriptions.filter(isActive);
  const total = totalYearly(active);
  if (total === 0) return [];

  return SUBSCRIPTION_CATEGORIES.map((category) => {
    const yearly = totalYearly(active.filter((s) => s.category === category));
    return { category, amount: toPeriod(yearly, per), share: yearly / total };
  })
    .filter((entry) => entry.share > 0)
    .sort((a, b) => b.share - a.share);
}

/** What one subscription is charged in the inclusive range (billing dates from its anchor). */
function chargesOf(subscription: Subscription, from: IsoDate, to: IsoDate): MinorUnits {
  const { anchorDate, billingCycle, amount } = subscription;
  return amount * billingDatesInRange(anchorDate, billingCycle, from, to).length;
}

/**
 * Actual charges (not normalised) falling in the inclusive date range, e.g. "this month".
 * Reconstructed from today's records: see "Historical data" in CLAUDE.md.
 */
export function chargesInRange(
  subscriptions: readonly Subscription[],
  from: IsoDate,
  to: IsoDate,
): MinorUnits {
  return subscriptions.filter(isActive).reduce((sum, s) => sum + chargesOf(s, from, to), 0);
}

export type MonthlyCharges = {
  /** First day of the calendar month. */
  month: IsoDate;
  amount: MinorUnits;
};

/** Actual charges per calendar month for `months` months ending with the month of `date`. */
export function monthlyCharges(
  subscriptions: readonly Subscription[],
  date: IsoDate,
  months: number,
): MonthlyCharges[] {
  const { start } = monthSpan(date, months);
  return Array.from({ length: months }, (_, index) => {
    const bounds = monthBounds(addMonths(start, index));
    return { month: bounds.start, amount: chargesInRange(subscriptions, bounds.start, bounds.end) };
  });
}

/**
 * Actual charges in the inclusive range per category (categories with charges only), largest
 * first. Amounts add up to `chargesInRange`; nothing charged → `[]`, so shares never divide by 0.
 */
export function chargesByCategory(
  subscriptions: readonly Subscription[],
  from: IsoDate,
  to: IsoDate,
): CategorySpend[] {
  const totals = new Map<SubscriptionCategory, MinorUnits>();
  for (const subscription of subscriptions.filter(isActive)) {
    const amount = chargesOf(subscription, from, to);
    totals.set(subscription.category, (totals.get(subscription.category) ?? 0) + amount);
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

/**
 * Whole-percent change from `previous` to `current` (e.g. -12 for a 12% drop), or `null` when
 * `previous` is 0 and there is nothing to compare against.
 */
export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
  // `|| 0` turns -0 (e.g. a -0.4% change) into 0.
  return Math.round(((current - previous) / previous) * 100) || 0;
}

export type UpcomingRenewal = {
  subscription: Subscription;
  date: IsoDate;
  /** 0 = today. */
  daysUntil: number;
};

/** Active subscriptions renewing within `withinDays` of `today` (inclusive), soonest first. */
export function upcomingRenewals(
  subscriptions: readonly Subscription[],
  today: IsoDate,
  withinDays: number,
): UpcomingRenewal[] {
  const horizon = addDays(today, withinDays);
  return subscriptions
    .filter(isActive)
    .map((subscription) => {
      const date = nextBillingDate(subscription.anchorDate, subscription.billingCycle, today);
      return { subscription, date, daysUntil: daysBetween(today, date) };
    })
    .filter((renewal) => renewal.date <= horizon)
    .sort(
      (a, b) => a.daysUntil - b.daysUntil || a.subscription.name.localeCompare(b.subscription.name),
    );
}
