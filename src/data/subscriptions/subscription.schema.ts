import { z } from 'zod';

import { BILLING_CYCLES } from '@/domain/billing/billing';
import { isIsoDate } from '@/domain/date/isoDate';
import { SUBSCRIPTION_CATEGORIES, SUBSCRIPTION_STATUSES } from '@/domain/subscription/subscription';
import { type Subscription } from '@/domain/subscription/subscription.types';

export const SUBSCRIPTION_NAME_MAX_LENGTH = 80;
export const SUBSCRIPTION_NOTES_MAX_LENGTH = 500;

const isoDateSchema = z.string().refine(isIsoDate, { message: 'Expected a YYYY-MM-DD date' });

/** A persisted subscription record (current version). */
export const subscriptionSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(SUBSCRIPTION_NAME_MAX_LENGTH),
  amount: z.int().nonnegative(),
  billingCycle: z.enum(BILLING_CYCLES),
  anchorDate: isoDateSchema,
  category: z.enum(SUBSCRIPTION_CATEGORIES),
  status: z.enum(SUBSCRIPTION_STATUSES),
  notes: z.string().trim().max(SUBSCRIPTION_NOTES_MAX_LENGTH).optional(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

/** The stored envelope. Records stay `unknown` here so one bad record can't sink the rest. */
export const persistedSubscriptionsSchema = z.object({
  version: z.int().positive(),
  subscriptions: z.array(z.unknown()),
});

export type PersistedSubscriptions = { version: number; subscriptions: Subscription[] };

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
