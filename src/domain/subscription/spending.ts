import {
  billingDatesInRange,
  type CostPeriod,
  nextBillingDate,
  yearlyCost,
} from '@/domain/billing/billing';
import { addDays, daysBetween, type IsoDate } from '@/domain/date/isoDate';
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

/** Actual charges (not normalised) falling in the inclusive date range, e.g. "this month". */
export function chargesInRange(
  subscriptions: readonly Subscription[],
  from: IsoDate,
  to: IsoDate,
): MinorUnits {
  return subscriptions
    .filter(isActive)
    .reduce(
      (sum, s) =>
        sum + s.amount * billingDatesInRange(s.anchorDate, s.billingCycle, from, to).length,
      0,
    );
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
