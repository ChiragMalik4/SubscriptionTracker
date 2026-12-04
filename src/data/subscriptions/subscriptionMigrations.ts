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
 */
export const SUBSCRIPTIONS_DATA_VERSION = 2;

/** Steps that need the current date receive it here, keeping each step a pure function. */
export function createSubscriptionMigrations({ today }: { today: IsoDate }): MigrationMap {
  return {
    1: (data) => upgradeV1ToV2(data, today),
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
