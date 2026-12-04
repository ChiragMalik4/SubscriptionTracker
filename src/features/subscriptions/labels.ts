import { APP_CONFIG } from '@/config/app.config';
import {
  BILLING_CYCLE_LABELS,
  BILLING_CYCLE_UNITS,
  BILLING_CYCLES,
  type BillingCycle,
} from '@/domain/billing/billing';
import { formatIsoDate, type IsoDate } from '@/domain/date/isoDate';
import { formatMoney, type MinorUnits } from '@/domain/money/money';
import {
  CATEGORY_LABELS,
  SUBSCRIPTION_CATEGORIES,
  type SubscriptionStatus,
} from '@/domain/subscription/subscription';

/** Display helpers bound to the app currency and locale. */

export const money = (amount: MinorUnits) =>
  formatMoney(amount, APP_CONFIG.currency, APP_CONFIG.locale);

export const displayDate = (date: IsoDate) => formatIsoDate(date, APP_CONFIG.locale);

export const pricePerCycle = (amount: MinorUnits, cycle: BillingCycle) =>
  `${money(amount)} / ${BILLING_CYCLE_UNITS[cycle]}`;

export function relativeDays(days: number): string {
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  return `in ${days} days`;
}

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
