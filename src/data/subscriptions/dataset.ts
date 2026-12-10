import { ZodError } from 'zod';

import { assertValidPayment } from '@/data/payments/payment.schema';
import { isPaid } from '@/domain/payment/payment';
import { type Payment } from '@/domain/payment/payment.types';
import { type Subscription } from '@/domain/subscription/subscription.types';

import { assertValidSubscription, removedSubscriptionIdSchema } from './subscription.schema';

/** A complete, consistent set of subscriptions and payments (what an import writes). */
export type Dataset = {
  subscriptions: Subscription[];
  payments: Payment[];
  /**
   * Subscriptions removed from the list whose payments are kept as history: their payments are
   * valid without the subscription. Only ids that still have payments are kept.
   */
  removedSubscriptionIds: string[];
};

/** How many records break each rule. Any non-zero count rejects the whole dataset. */
export type DatasetProblems = {
  invalidSubscriptions: number;
  invalidPayments: number;
  /** Records sharing an id with an earlier record. */
  duplicateIds: number;
  /** Payments whose subscription is neither in the dataset nor removed from the list. */
  orphanPayments: number;
  /** A second successful payment for the same occurrence of a subscription. */
  duplicatePaid: number;
  /** Removed-subscription ids that are invalid, repeated, or still name a subscription. */
  invalidRemovedIds: number;
};

export type DatasetCheck =
  { ok: true; dataset: Dataset } | { ok: false; problems: DatasetProblems };

/**
 * Strictly validates every record and the invariants stored data always keeps (unique ids, each
 * payment's subscription present or removed from the list, one successful payment per
 * occurrence); nothing is skipped or repaired, except that removed ids no payment refers to are
 * dropped (they carry nothing). Recording-time rules (`checkPayment`: on the current schedule, not in the future) are
 * deliberately not applied: valid history can break them — editing a subscription's anchor date or
 * cycle keeps its payments, and a device clock change can leave dates "in the future" — so applying
 * them would make the app's own backups unimportable.
 */
export function checkDataset(
  subscriptions: readonly unknown[],
  payments: readonly unknown[],
  removedSubscriptionIds: readonly unknown[],
): DatasetCheck {
  const problems: DatasetProblems = {
    invalidSubscriptions: 0,
    invalidPayments: 0,
    duplicateIds: 0,
    orphanPayments: 0,
    duplicatePaid: 0,
    invalidRemovedIds: 0,
  };
  const ids = new Set<string>();
  const unique = <T extends { id: string }>(record: T): boolean => {
    if (ids.has(record.id)) {
      problems.duplicateIds += 1;
      return false;
    }
    ids.add(record.id);
    return true;
  };

  const validSubscriptions: Subscription[] = [];
  for (const record of subscriptions) {
    const subscription = strictly(assertValidSubscription, record);
    if (!subscription) problems.invalidSubscriptions += 1;
    else if (unique(subscription)) validSubscriptions.push(subscription);
  }

  const subscriptionIds = new Set(validSubscriptions.map((s) => s.id));
  const removedIds = new Set<string>();
  for (const entry of removedSubscriptionIds) {
    const parsed = removedSubscriptionIdSchema.safeParse(entry);
    if (!parsed.success || removedIds.has(parsed.data) || subscriptionIds.has(parsed.data)) {
      problems.invalidRemovedIds += 1;
    } else {
      removedIds.add(parsed.data);
    }
  }

  const settled = new Set<string>();
  const validPayments: Payment[] = [];
  for (const record of payments) {
    const payment = strictly(assertValidPayment, record);
    if (!payment) {
      problems.invalidPayments += 1;
      continue;
    }
    if (!unique(payment)) continue;
    if (!subscriptionIds.has(payment.subscriptionId) && !removedIds.has(payment.subscriptionId)) {
      problems.orphanPayments += 1;
      continue;
    }
    if (isPaid(payment)) {
      const occurrence = `${payment.subscriptionId}|${payment.dueDate}`;
      if (settled.has(occurrence)) {
        problems.duplicatePaid += 1;
        continue;
      }
      settled.add(occurrence);
    }
    validPayments.push(payment);
  }

  if (Object.values(problems).some((count) => count > 0)) return { ok: false, problems };
  return {
    ok: true,
    dataset: {
      subscriptions: validSubscriptions,
      payments: validPayments,
      removedSubscriptionIds: keptRemovedIds(removedIds, validPayments),
    },
  };
}

/** The removed ids some payment still refers to, in their original order. */
export function keptRemovedIds(
  removedIds: Iterable<string>,
  payments: readonly Pick<Payment, 'subscriptionId'>[],
): string[] {
  const referenced = new Set(payments.map((payment) => payment.subscriptionId));
  return [...removedIds].filter((id) => referenced.has(id));
}

function strictly<T>(assert: (value: unknown) => T, value: unknown): T | null {
  try {
    return assert(value);
  } catch (error) {
    if (error instanceof ZodError) return null;
    throw error;
  }
}

/** "2 invalid payments, 1 payment without its subscription". */
export function describeDatasetProblems(problems: DatasetProblems): string {
  const parts: string[] = [];
  const add = (count: number, one: string, many: string) => {
    if (count > 0) parts.push(`${count} ${count === 1 ? one : many}`);
  };
  add(problems.invalidSubscriptions, 'invalid subscription', 'invalid subscriptions');
  add(problems.invalidPayments, 'invalid payment', 'invalid payments');
  add(problems.duplicateIds, 'duplicate record', 'duplicate records');
  add(
    problems.orphanPayments,
    'payment without its subscription',
    'payments without their subscription',
  );
  add(
    problems.duplicatePaid,
    'second successful payment for the same billing date',
    'second successful payments for the same billing date',
  );
  add(
    problems.invalidRemovedIds,
    'invalid removed-subscription reference',
    'invalid removed-subscription references',
  );
  return parts.join(', ');
}
