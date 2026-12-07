import { z } from 'zod';

import { isoDateSchema } from '@/data/subscriptions/subscription.schema';
import { SUPPORTED_CURRENCIES } from '@/domain/money/money';
import { PAYMENT_NOTE_MAX_LENGTH } from '@/domain/payment/payment';
import { type Payment } from '@/domain/payment/payment.types';
import {
  SUBSCRIPTION_CATEGORIES,
  SUBSCRIPTION_NAME_MAX_LENGTH,
} from '@/domain/subscription/subscription';

const paymentBaseSchema = z.object({
  id: z.string().min(1),
  subscriptionId: z.string().min(1),
  dueDate: isoDateSchema,
  amount: z.int().nonnegative(),
  currency: z.enum(SUPPORTED_CURRENCIES),
  subscriptionName: z.string().trim().min(1).max(SUBSCRIPTION_NAME_MAX_LENGTH),
  category: z.enum(SUBSCRIPTION_CATEGORIES),
  note: z.string().trim().max(PAYMENT_NOTE_MAX_LENGTH).optional(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

/**
 * A persisted payment record (current version). A successful payment has `paidOn` (money moved);
 * a failed attempt has `attemptedOn` and no payment date at all.
 */
export const paymentSchema = z.discriminatedUnion('status', [
  paymentBaseSchema.extend({ status: z.literal('paid'), paidOn: isoDateSchema }),
  paymentBaseSchema.extend({ status: z.literal('failed'), attemptedOn: isoDateSchema }),
]);

/** Validates and normalises one record (trims text, drops unknown keys and empty notes). */
export function parsePayment(value: unknown): Payment | null {
  const result = paymentSchema.safeParse(value);
  return result.success ? toPayment(result.data) : null;
}

/** Like `parsePayment` but throws a `z.ZodError` describing every problem. */
export function assertValidPayment(value: unknown): Payment {
  return toPayment(paymentSchema.parse(value));
}

// Zod infers `note?: string | undefined`; the domain type (exactOptionalPropertyTypes) omits it.
function toPayment({ note, ...rest }: z.infer<typeof paymentSchema>): Payment {
  return note ? { ...rest, note } : rest;
}
