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
import {
  addToTotals,
  currenciesIn,
  type Conversion,
  type ConvertedTotal,
  convertTotals,
  type CurrencyTotals,
  scaleTotals,
  sumByCurrency,
} from '@/domain/money/exchange';
import { type MinorUnits } from '@/domain/money/money';
import { SUBSCRIPTION_CATEGORIES, type SubscriptionCategory } from './subscription';
import { type Subscription } from './subscription.types';

/**
 * Spending rules. Only active subscriptions count; cancelled ones are history.
 * Amounts are summed exactly per currency (yearly cost is an integer), then converted to the
 * display currency and rounded once (`convertTotals`); amounts without a rate are reported in
 * `unconverted`, never added.
 */

export function isActive(subscription: Subscription): boolean {
  return subscription.status === 'active';
}

/** Exact yearly cost of the active subscriptions, per currency. */
function totalYearly(subscriptions: readonly Subscription[]): CurrencyTotals {
  return sumByCurrency(
    subscriptions
      .filter(isActive)
      .map((s) => ({ currency: s.currency, amount: yearlyCost(s.amount, s.billingCycle) })),
  );
}

function toPeriod(yearly: CurrencyTotals, per: CostPeriod): CurrencyTotals {
  return per === 'year' ? yearly : scaleTotals(yearly, 1 / 12);
}

/** Normalised recurring spend of all active subscriptions, per month or per year. */
export function recurringSpend(
  subscriptions: readonly Subscription[],
  per: CostPeriod,
  conversion: Conversion,
): ConvertedTotal {
  return convertTotals(toPeriod(totalYearly(subscriptions), per), conversion);
}

export type CategorySpend = ConvertedTotal & {
  category: SubscriptionCategory;
  /**
   * Fraction of the converted total, 0–1; `null` when any amount couldn't be converted (a share
   * of a partial total would mislead).
   */
  share: number | null;
};

/**
 * Converts per-category totals and ranks them, largest converted amount first. Categories with
 * nothing (converted or not) are left out; nothing at all → `[]`, so shares never divide by 0.
 */
export function rankCategories(
  totals: ReadonlyMap<SubscriptionCategory, CurrencyTotals>,
  conversion: Conversion,
): CategorySpend[] {
  const entries = SUBSCRIPTION_CATEGORIES.map((category) => ({
    category,
    ...convertTotals(totals.get(category) ?? {}, conversion),
  })).filter((entry) => entry.amount !== 0 || !entry.complete);
  const total = entries.reduce((sum, entry) => sum + entry.amount, 0);
  const complete = entries.every((entry) => entry.complete);
  return entries
    .map((entry) => ({ ...entry, share: complete && total > 0 ? entry.amount / total : null }))
    .sort((a, b) => b.amount - a.amount);
}

function addTo(
  totals: Map<SubscriptionCategory, CurrencyTotals>,
  category: SubscriptionCategory,
  amounts: CurrencyTotals,
) {
  let merged = totals.get(category) ?? {};
  for (const currency of currenciesIn(amounts)) {
    merged = addToTotals(merged, currency, amounts[currency] ?? 0);
  }
  totals.set(category, merged);
}

/** Normalised spend per category, largest first (see `rankCategories`). */
export function spendByCategory(
  subscriptions: readonly Subscription[],
  per: CostPeriod,
  conversion: Conversion,
): CategorySpend[] {
  const totals = new Map<SubscriptionCategory, CurrencyTotals>();
  for (const subscription of subscriptions.filter(isActive)) {
    addTo(totals, subscription.category, toPeriod(totalYearly([subscription]), per));
  }
  return rankCategories(totals, conversion);
}

/** What one subscription is charged in the inclusive range (billing dates from its anchor). */
function chargesOf(subscription: Subscription, from: IsoDate, to: IsoDate): MinorUnits {
  const { anchorDate, billingCycle, amount } = subscription;
  return amount * billingDatesInRange(anchorDate, billingCycle, from, to).length;
}

function chargeTotals(
  subscriptions: readonly Subscription[],
  from: IsoDate,
  to: IsoDate,
): CurrencyTotals {
  return sumByCurrency(
    subscriptions
      .filter(isActive)
      .map((s) => ({ currency: s.currency, amount: chargesOf(s, from, to) })),
  );
}

/**
 * Actual charges (not normalised) falling in the inclusive date range, e.g. "this month".
 * Reconstructed from today's records: see "Historical data" in CLAUDE.md.
 */
export function chargesInRange(
  subscriptions: readonly Subscription[],
  from: IsoDate,
  to: IsoDate,
  conversion: Conversion,
): ConvertedTotal {
  return convertTotals(chargeTotals(subscriptions, from, to), conversion);
}

export type MonthlyCharges = ConvertedTotal & {
  /** First day of the calendar month. */
  month: IsoDate;
};

/** Actual charges per calendar month for `months` months ending with the month of `date`. */
export function monthlyCharges(
  subscriptions: readonly Subscription[],
  date: IsoDate,
  months: number,
  conversion: Conversion,
): MonthlyCharges[] {
  const { start } = monthSpan(date, months);
  return Array.from({ length: months }, (_, index) => {
    const bounds = monthBounds(addMonths(start, index));
    return {
      month: bounds.start,
      ...chargesInRange(subscriptions, bounds.start, bounds.end, conversion),
    };
  });
}

/**
 * Actual charges in the inclusive range per category (categories with charges only), largest
 * first (see `rankCategories`).
 */
export function chargesByCategory(
  subscriptions: readonly Subscription[],
  from: IsoDate,
  to: IsoDate,
  conversion: Conversion,
): CategorySpend[] {
  const totals = new Map<SubscriptionCategory, CurrencyTotals>();
  for (const subscription of subscriptions.filter(isActive)) {
    addTo(totals, subscription.category, chargeTotals([subscription], from, to));
  }
  return rankCategories(totals, conversion);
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

/**
 * `percentChange` between two converted totals, or `null` unless both are complete: a change
 * against a partial total would mislead.
 */
export function totalChange(current: ConvertedTotal, previous: ConvertedTotal): number | null {
  if (!current.complete || !previous.complete) return null;
  return percentChange(current.amount, previous.amount);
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
