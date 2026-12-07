import {
  BILLING_CYCLE_LABELS,
  BILLING_CYCLE_UNITS,
  BILLING_CYCLES,
  type BillingCycle,
} from '@/domain/billing/billing';
import { type CurrencyCode, type MinorUnits } from '@/domain/money/money';
import {
  CATEGORY_LABELS,
  SUBSCRIPTION_CATEGORIES,
  type SubscriptionStatus,
} from '@/domain/subscription/subscription';
import { money } from '@/lib/format';

/** Subscription-specific labels and choice lists. Generic formatters live in `@/lib/format`. */

export const pricePerCycle = (amount: MinorUnits, cycle: BillingCycle, currency: CurrencyCode) =>
  `${money(amount, currency)} / ${BILLING_CYCLE_UNITS[cycle]}`;

export const BILLING_CYCLE_CHOICES = BILLING_CYCLES.map((value) => ({
  value,
  label: BILLING_CYCLE_LABELS[value],
}));

export const CATEGORY_CHOICES = SUBSCRIPTION_CATEGORIES.map((value) => ({
  value,
  label: CATEGORY_LABELS[value],
}));

export const STATUS_CHOICES: readonly { value: SubscriptionStatus; label: string }[] = [
  { value: 'active', label: 'Active' },
  { value: 'cancelled', label: 'Cancelled' },
];
