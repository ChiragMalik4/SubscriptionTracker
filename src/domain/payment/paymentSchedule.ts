import {
  type BillingCycle,
  billingDatesInRange,
  isBillingDate,
  nextBillingDate,
  previousBillingDate,
} from '@/domain/billing/billing';
import { addDays, compareIsoDates, daysBetween, type IsoDate } from '@/domain/date/isoDate';
import { type Subscription } from '@/domain/subscription/subscription.types';

import { isPaid } from './payment';
import { type Payment, type PaymentDraft } from './payment.types';

/**
 * Payment schedule rules. A subscription's *next due date* is the first billing occurrence after
 * its latest successfully paid occurrence (missed ones are forgiven once a later one is paid),
 * never before `paymentsTrackedFrom`. Expected payments show exactly that one occurrence per
 * active subscription — overdue when it is before today — never a backlog.
 */

/** The occurrence a new subscription's initial payment covers: the current billing period's. */
export function initialOccurrence(anchor: IsoDate, cycle: BillingCycle, today: IsoDate): IsoDate {
  return previousBillingDate(anchor, cycle, today) ?? anchor;
}

function latestPaidDueDate(payments: readonly Payment[], subscriptionId: string): IsoDate | null {
  let latest: IsoDate | null = null;
  for (const payment of payments) {
    if (payment.subscriptionId !== subscriptionId || !isPaid(payment)) continue;
    if (latest === null || compareIsoDates(payment.dueDate, latest) > 0) latest = payment.dueDate;
  }
  return latest;
}

/** Next unpaid billing occurrence, or `null` for a cancelled subscription. */
export function nextDueDate(
  subscription: Subscription,
  payments: readonly Payment[],
): IsoDate | null {
  if (subscription.status !== 'active') return null;
  const { anchorDate, billingCycle, paymentsTrackedFrom } = subscription;
  const latestPaid = latestPaidDueDate(payments, subscription.id);
  const afterPaid = latestPaid === null ? null : addDays(latestPaid, 1);
  const from =
    afterPaid !== null && compareIsoDates(afterPaid, paymentsTrackedFrom) > 0
      ? afterPaid
      : paymentsTrackedFrom;
  return nextBillingDate(anchorDate, billingCycle, from);
}

export type ExpectedPayment = {
  subscription: Subscription;
  dueDate: IsoDate;
  /** Negative when overdue, 0 = due today. */
  daysUntil: number;
  overdue: boolean;
};

/** The next unpaid occurrence of every active subscription, earliest first (overdue first). */
export function expectedPayments(
  subscriptions: readonly Subscription[],
  payments: readonly Payment[],
  today: IsoDate,
): ExpectedPayment[] {
  const expected: ExpectedPayment[] = [];
  for (const subscription of subscriptions) {
    const dueDate = nextDueDate(subscription, payments);
    if (dueDate === null) continue;
    const daysUntil = daysBetween(today, dueDate);
    expected.push({ subscription, dueDate, daysUntil, overdue: daysUntil < 0 });
  }
  return expected.sort(
    (a, b) => a.daysUntil - b.daysUntil || a.subscription.name.localeCompare(b.subscription.name),
  );
}

/**
 * Occurrences the user can record a payment for: from the next due date up to the current-or-next
 * occurrence (so an overdue backlog can be settled or skipped), at most `limit`, most recent kept.
 */
export function payableOccurrences(
  subscription: Subscription,
  payments: readonly Payment[],
  today: IsoDate,
  limit = 6,
): IsoDate[] {
  const start = nextDueDate(subscription, payments);
  if (start === null) return [];
  const { anchorDate, billingCycle } = subscription;
  const end = nextBillingDate(anchorDate, billingCycle, today);
  if (compareIsoDates(start, end) >= 0) return [start];
  return billingDatesInRange(anchorDate, billingCycle, start, end).slice(-limit);
}

export type PaymentRejection = 'not-a-billing-date' | 'future-date' | 'duplicate';

export const PAYMENT_REJECTION_MESSAGES: Record<PaymentRejection, string> = {
  'not-a-billing-date': 'That date is not one of this subscription’s billing dates.',
  'future-date': 'A payment can’t be dated in the future.',
  duplicate: 'A successful payment is already recorded for this billing date.',
};

/**
 * Business rules for recording a payment against `subscription` given its existing payments:
 * the occurrence must be on the schedule, the payment/attempt date can't be after today, and an
 * occurrence can have at most one successful payment (failed attempts may repeat).
 */
export function checkPayment(
  subscription: Subscription,
  payments: readonly Payment[],
  draft: PaymentDraft,
  today: IsoDate,
): PaymentRejection | null {
  if (!isBillingDate(subscription.anchorDate, subscription.billingCycle, draft.dueDate)) {
    return 'not-a-billing-date';
  }
  const date = draft.status === 'paid' ? draft.paidOn : draft.attemptedOn;
  if (compareIsoDates(date, today) > 0) return 'future-date';
  if (
    draft.status === 'paid' &&
    payments.some(
      (p) => p.subscriptionId === subscription.id && isPaid(p) && p.dueDate === draft.dueDate,
    )
  ) {
    return 'duplicate';
  }
  return null;
}
