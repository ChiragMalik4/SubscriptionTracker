import { z } from 'zod';

import { BILLING_CYCLES } from '@/domain/billing/billing';
import { isIsoDate } from '@/domain/date/isoDate';
import { SUPPORTED_CURRENCIES } from '@/domain/money/money';
import {
  SUBSCRIPTION_CATEGORIES,
  SUBSCRIPTION_NAME_MAX_LENGTH,
  SUBSCRIPTION_NOTES_MAX_LENGTH,
  SUBSCRIPTION_STATUSES,
} from '@/domain/subscription/subscription';
import { type Payment } from '@/domain/payment/payment.types';
import { type Subscription } from '@/domain/subscription/subscription.types';

export const isoDateSchema = z
  .string()
  .refine(isIsoDate, { message: 'Expected a YYYY-MM-DD date' });

/** A persisted subscription record (current version). */
export const subscriptionSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(SUBSCRIPTION_NAME_MAX_LENGTH),
  amount: z.int().nonnegative(),
  currency: z.enum(SUPPORTED_CURRENCIES),
  billingCycle: z.enum(BILLING_CYCLES),
  anchorDate: isoDateSchema,
  category: z.enum(SUBSCRIPTION_CATEGORIES),
  status: z.enum(SUBSCRIPTION_STATUSES),
  notes: z.string().trim().max(SUBSCRIPTION_NOTES_MAX_LENGTH).optional(),
  paymentsTrackedFrom: isoDateSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

/** Just the version of any stored envelope, read before migrating (other keys are kept). */
export const persistedVersionSchema = z.looseObject({ version: z.int().positive() });

/**
 * The stored envelope (current version). Records stay `unknown` here so one bad record can't
 * sink the rest.
 */
export const persistedDataSchema = z.object({
  version: z.int().positive(),
  subscriptions: z.array(z.unknown()),
  payments: z.array(z.unknown()),
  removedSubscriptionIds: z.array(z.unknown()),
});

export type PersistedData = {
  version: number;
  subscriptions: Subscription[];
  payments: Payment[];
  /** Subscriptions removed from the list whose payments are kept as history. */
  removedSubscriptionIds: string[];
};

/** One entry of `removedSubscriptionIds`: a subscription id (like `subscriptionSchema.id`). */
export const removedSubscriptionIdSchema = z.string().min(1);

/**
 * Validates and normalises one record (trims text, drops unknown keys and empty notes).
 * Returns `null` for invalid input.
 */
export function parseSubscription(value: unknown): Subscription | null {
  const result = subscriptionSchema.safeParse(value);
  if (!result.success) return null;
  return toSubscription(result.data);
}

/** Like `parseSubscription` but throws a `z.ZodError` describing every problem. */
export function assertValidSubscription(value: unknown): Subscription {
  return toSubscription(subscriptionSchema.parse(value));
}

// Zod infers `notes?: string | undefined`; the domain type (exactOptionalPropertyTypes) omits it.
function toSubscription({ notes, ...rest }: z.infer<typeof subscriptionSchema>): Subscription {
  return notes ? { ...rest, notes } : rest;
}
