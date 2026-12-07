import { z } from 'zod';

import { BILLING_CYCLES, type BillingCycle } from '@/domain/billing/billing';
import { type IsoDate, isIsoDate } from '@/domain/date/isoDate';
import { formatMoneyInput, parseMoneyInput } from '@/domain/money/money';
import {
  SUBSCRIPTION_CATEGORIES,
  SUBSCRIPTION_NAME_MAX_LENGTH,
  SUBSCRIPTION_NOTES_MAX_LENGTH,
  SUBSCRIPTION_STATUSES,
  type SubscriptionCategory,
  type SubscriptionStatus,
} from '@/domain/subscription/subscription';
import {
  type Subscription,
  type SubscriptionInput,
} from '@/domain/subscription/subscription.types';

/** Raw form state: text inputs stay strings until validation converts them. */
export type SubscriptionFormValues = {
  name: string;
  /** Rupees as typed, e.g. "649.50"; converted to paise on submit. */
  amount: string;
  billingCycle: BillingCycle;
  anchorDate: IsoDate;
  category: SubscriptionCategory;
  status: SubscriptionStatus;
  notes: string;
};

export type SubscriptionFormField = keyof SubscriptionFormValues;
export type SubscriptionFormErrors = Partial<Record<SubscriptionFormField, string>>;

/** Amount as typed → minor units; must be a valid amount above 0. Shared by the payment forms. */
export const moneyAmountSchema = z
  .string()
  .trim()
  .min(1, 'Enter an amount')
  .transform((text, ctx) => {
    const paise = parseMoneyInput(text);
    if (paise === null) {
      ctx.addIssue({ code: 'custom', message: 'Enter a valid amount, e.g. 649 or 649.50' });
      return z.NEVER;
    }
    if (paise === 0) {
      ctx.addIssue({ code: 'custom', message: 'Amount must be more than 0' });
      return z.NEVER;
    }
    return paise;
  });

/** The first message per top-level field. */
export function collectFieldErrors<F extends string>(
  error: z.ZodError,
): Partial<Record<F, string>> {
  const errors: Partial<Record<F, string>> = {};
  for (const issue of error.issues) {
    const field = issue.path[0] as F | undefined;
    if (field !== undefined && errors[field] === undefined) errors[field] = issue.message;
  }
  return errors;
}

export const subscriptionFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Enter a name')
    .max(SUBSCRIPTION_NAME_MAX_LENGTH, `Use ${SUBSCRIPTION_NAME_MAX_LENGTH} characters or fewer`),
  amount: moneyAmountSchema,
  billingCycle: z.enum(BILLING_CYCLES, { error: 'Choose a billing cycle' }),
  anchorDate: z.string().refine(isIsoDate, 'Choose a valid date'),
  category: z.enum(SUBSCRIPTION_CATEGORIES, { error: 'Choose a category' }),
  status: z.enum(SUBSCRIPTION_STATUSES, { error: 'Choose a status' }),
  notes: z
    .string()
    .trim()
    .max(SUBSCRIPTION_NOTES_MAX_LENGTH, `Use ${SUBSCRIPTION_NOTES_MAX_LENGTH} characters or fewer`),
});

export type SubscriptionFormResult =
  { success: true; input: SubscriptionInput } | { success: false; errors: SubscriptionFormErrors };

/**
 * Validates form values and converts them to a `SubscriptionInput` (amount in paise).
 * Returns the first message per field. Empty notes are sent as `''`, which clears them on update.
 */
export function validateSubscriptionForm(values: SubscriptionFormValues): SubscriptionFormResult {
  const result = subscriptionFormSchema.safeParse(values);
  if (result.success) {
    return { success: true, input: result.data };
  }
  return { success: false, errors: collectFieldErrors<SubscriptionFormField>(result.error) };
}

export function createEmptyFormValues(today: IsoDate): SubscriptionFormValues {
  return {
    name: '',
    amount: '',
    billingCycle: 'monthly',
    anchorDate: today,
    category: 'entertainment',
    status: 'active',
    notes: '',
  };
}

export function toFormValues(subscription: Subscription): SubscriptionFormValues {
  return {
    name: subscription.name,
    amount: formatMoneyInput(subscription.amount),
    billingCycle: subscription.billingCycle,
    anchorDate: subscription.anchorDate,
    category: subscription.category,
    status: subscription.status,
    notes: subscription.notes ?? '',
  };
}
