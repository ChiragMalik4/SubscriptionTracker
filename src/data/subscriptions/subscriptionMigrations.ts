import { z } from 'zod';

import { type MigrationMap } from '@/data/persistence/migrate';
import { BILLING_CYCLES, type BillingCycle, nextBillingDate } from '@/domain/billing/billing';
import { type IsoDate, isIsoDate } from '@/domain/date/isoDate';

/**
 * Version of the persisted subscriptions envelope. Bump it whenever the stored shape changes and
 * add a step below that upgrades the previous version (keyed by the version it upgrades from).
 *
 * - v1: `{ version, subscriptions }`
 * - v2: `{ version, subscriptions, payments }`; subscriptions gain `paymentsTrackedFrom`.
 * - v3: subscriptions and payments gain `currency` (their own original currency).
 * - v4: the envelope gains `removedSubscriptionIds` (subscriptions removed from the list whose
 *   payments are kept as history).
 */
export const SUBSCRIPTIONS_DATA_VERSION = 4;

/** Steps that need the current date receive it here, keeping each step a pure function. */
export function createSubscriptionMigrations({ today }: { today: IsoDate }): MigrationMap {
  return {
    1: (data) => upgradeV1ToV2(data, today),
    2: upgradeV2ToV3,
    3: upgradeV3ToV4,
  };
}

const v1EnvelopeSchema = z.looseObject({ subscriptions: z.array(z.unknown()) });

const isBillingCycle = (value: unknown): value is BillingCycle =>
  BILLING_CYCLES.includes(value as BillingCycle);

/**
 * v1 → v2: adds an empty payment history and, per subscription, `paymentsTrackedFrom` = the next
 * upcoming billing date (today counts). Payment history is never invented, so occurrences before
 * the upgrade are neither paid nor overdue. Records too malformed to compute that are left as they
 * are; the repository's record validation then skips and backs them up.
 */
export function upgradeV1ToV2(data: unknown, today: IsoDate) {
  const { subscriptions } = v1EnvelopeSchema.parse(data);
  return {
    version: 2,
    subscriptions: subscriptions.map((record) => {
      if (typeof record !== 'object' || record === null) return record;
      const { anchorDate, billingCycle } = record as Record<string, unknown>;
      if (!isIsoDate(anchorDate) || !isBillingCycle(billingCycle)) return record;
      return { ...record, paymentsTrackedFrom: nextBillingDate(anchorDate, billingCycle, today) };
    }),
    payments: [] as unknown[],
  };
}

/** Amounts stored before v3 were entered as rupees: the only currency the app then had. */
export const PRE_V3_CURRENCY = 'INR';

const v2EnvelopeSchema = z.looseObject({
  subscriptions: z.array(z.unknown()),
  payments: z.array(z.unknown()),
});

const withCurrency = (record: unknown): unknown =>
  typeof record === 'object' && record !== null && !('currency' in record)
    ? { ...record, currency: PRE_V3_CURRENCY }
    : record;

/**
 * v2 → v3: every subscription and payment without a `currency` gets `INR`; amounts are unchanged.
 * Anything else (a record that already names a currency, non-object records) is left as it is for
 * the repository's record validation to accept or back up.
 */
export function upgradeV2ToV3(data: unknown) {
  const { subscriptions, payments } = v2EnvelopeSchema.parse(data);
  return {
    version: 3,
    subscriptions: subscriptions.map(withCurrency),
    payments: payments.map(withCurrency),
  };
}

/**
 * v3 → v4: adds an empty `removedSubscriptionIds`. Records are unchanged: nothing had been
 * removed from the list before v4 (payments without a subscription stay hidden, as before).
 */
export function upgradeV3ToV4(data: unknown) {
  const { subscriptions, payments } = v2EnvelopeSchema.parse(data);
  return { version: 4, subscriptions, payments, removedSubscriptionIds: [] as unknown[] };
}
