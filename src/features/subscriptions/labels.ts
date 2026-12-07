import {
  BILLING_CYCLE_LABELS,
  BILLING_CYCLE_UNITS,
  BILLING_CYCLES,
  type BillingCycle,
  type CostPeriod,
  yearlyCost,
} from '@/domain/billing/billing';
import { type Conversion, convertTotals } from '@/domain/money/exchange';
import { type CurrencyCode, type MinorUnits, SUPPORTED_CURRENCIES } from '@/domain/money/money';
import {
  CATEGORY_LABELS,
  SUBSCRIPTION_CATEGORIES,
  type SubscriptionStatus,
} from '@/domain/subscription/subscription';
import { type Subscription } from '@/domain/subscription/subscription.types';
import { money, moneyIn } from '@/lib/format';

/** Subscription-specific labels and choice lists. Generic formatters live in `@/lib/format`. */

/** "US$12.99 / month": the price in its own currency (distinct symbol unless it is `display`). */
export const pricePerCycle = (
  amount: MinorUnits,
  cycle: BillingCycle,
  currency: CurrencyCode,
  display: CurrencyCode,
) => `${moneyIn(amount, currency, display)} / ${BILLING_CYCLE_UNITS[cycle]}`;

/**
 * A subscription's normalised cost per month or year in the display currency, converted from its
 * exact yearly cost and rounded once; null without a rate.
 */
export function convertedCost(
  { amount, billingCycle, currency }: Pick<Subscription, 'amount' | 'billingCycle' | 'currency'>,
  per: CostPeriod,
  conversion: Conversion,
): MinorUnits | null {
  const yearly = yearlyCost(amount, billingCycle);
  const total = convertTotals({ [currency]: per === 'year' ? yearly : yearly / 12 }, conversion);
  return total.complete ? total.amount : null;
}

/** " (≈ ₹1,083.33)" after an amount in another currency; "" when it is in `display` or has no rate. */
export function approximately(
  converted: MinorUnits | null,
  currency: CurrencyCode,
  display: CurrencyCode,
) {
  return currency === display || converted === null ? '' : ` (≈ ${money(converted, display)})`;
}

export const BILLING_CYCLE_CHOICES = BILLING_CYCLES.map((value) => ({
  value,
  label: BILLING_CYCLE_LABELS[value],
}));

export const CURRENCY_CHOICES = SUPPORTED_CURRENCIES.map((value) => ({ value, label: value }));

export const CATEGORY_CHOICES = SUBSCRIPTION_CATEGORIES.map((value) => ({
  value,
  label: CATEGORY_LABELS[value],
}));

export const STATUS_CHOICES: readonly { value: SubscriptionStatus; label: string }[] = [
  { value: 'active', label: 'Active' },
  { value: 'cancelled', label: 'Cancelled' },
];
