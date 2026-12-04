import { z } from 'zod';

import { compareIsoDates, type IsoDate, isIsoDate } from '@/domain/date/isoDate';
import { formatMoneyInput, type MinorUnits } from '@/domain/money/money';
import { PAYMENT_NOTE_MAX_LENGTH, PAYMENT_STATUSES } from '@/domain/payment/payment';
import {
  type InitialPaymentDraft,
  type PaymentDraft,
  type PaymentStatus,
} from '@/domain/payment/payment.types';

import { collectFieldErrors, moneyAmountSchema } from './subscriptionForm.schema';

const pastOrTodaySchema = (today: IsoDate, futureMessage: string) =>
  z
    .string()
    .refine(isIsoDate, 'Choose a valid date')
    .refine((date) => compareIsoDates(date, today) <= 0, futureMessage);

/* ---------------------------------------------------------------- initial payment (add form) */

export type InitialPaymentChoice = 'paid' | 'unpaid';

export const INITIAL_PAYMENT_CHOICES: readonly { value: InitialPaymentChoice; label: string }[] = [
  { value: 'paid', label: 'Paid' },
  { value: 'unpaid', label: 'Not paid yet' },
];

/** The add form's "Initial payment" section. `choice` starts unanswered: nothing is assumed. */
export type InitialPaymentFormValues = {
  choice: InitialPaymentChoice | null;
  paidOn: IsoDate;
  /** Rupees as typed. */
  amount: string;
};

export type InitialPaymentFormErrors = Partial<Record<keyof InitialPaymentFormValues, string>>;

export function createInitialPaymentValues(today: IsoDate): InitialPaymentFormValues {
  return { choice: null, paidOn: today, amount: '' };
}

/**
 * Validates the initial-payment section. "Not paid yet" yields `null` (no payment is recorded);
 * "Paid" yields a successful payment draft — its occurrence is assigned when saving.
 */
export function validateInitialPaymentForm(
  values: InitialPaymentFormValues,
  today: IsoDate,
):
  | { success: true; draft: InitialPaymentDraft | null }
  | { success: false; errors: InitialPaymentFormErrors } {
  if (values.choice === null) {
    return {
      success: false,
      errors: { choice: 'Choose whether the first payment has been made' },
    };
  }
  if (values.choice === 'unpaid') return { success: true, draft: null };

  const result = z
    .object({
      paidOn: pastOrTodaySchema(today, 'A payment date can’t be in the future'),
      amount: moneyAmountSchema,
    })
    .safeParse(values);
  if (!result.success) {
    return {
      success: false,
      errors: collectFieldErrors<keyof InitialPaymentFormValues>(result.error),
    };
  }
  return {
    success: true,
    draft: { status: 'paid', paidOn: result.data.paidOn, amount: result.data.amount },
  };
}

/* ------------------------------------------------------------------- record a payment form */

export type PaymentFormValues = {
  /** The billing occurrence being paid (one of `payableOccurrences`). */
  dueDate: IsoDate;
  status: PaymentStatus;
  /** Payment date when paid, attempt date when failed. */
  date: IsoDate;
  amount: string;
  note: string;
};

export type PaymentFormErrors = Partial<Record<keyof PaymentFormValues, string>>;

export const PAYMENT_STATUS_CHOICES: readonly { value: PaymentStatus; label: string }[] =
  PAYMENT_STATUSES.map((value) => ({
    value,
    label: value === 'paid' ? 'Paid' : 'Failed',
  }));

export function createPaymentFormValues(
  dueDate: IsoDate,
  price: MinorUnits,
  today: IsoDate,
): PaymentFormValues {
  // Paying a future occurrence early happens today; otherwise default to the due date.
  const date = compareIsoDates(dueDate, today) <= 0 ? dueDate : today;
  return { dueDate, status: 'paid', date, amount: formatMoneyInput(price), note: '' };
}

export function validatePaymentForm(
  values: PaymentFormValues,
  today: IsoDate,
): { success: true; draft: PaymentDraft } | { success: false; errors: PaymentFormErrors } {
  const result = z
    .object({
      dueDate: z.string().refine(isIsoDate, 'Choose a billing date'),
      status: z.enum(PAYMENT_STATUSES, { error: 'Choose a status' }),
      date: pastOrTodaySchema(today, 'The date can’t be in the future'),
      amount: moneyAmountSchema,
      note: z
        .string()
        .trim()
        .max(PAYMENT_NOTE_MAX_LENGTH, `Use ${PAYMENT_NOTE_MAX_LENGTH} characters or fewer`),
    })
    .safeParse(values);
  if (!result.success) {
    return { success: false, errors: collectFieldErrors<keyof PaymentFormValues>(result.error) };
  }

  const { dueDate, status, date, amount, note } = result.data;
  const outcome =
    status === 'paid'
      ? ({ status, paidOn: date } as const)
      : ({ status, attemptedOn: date } as const);
  return {
    success: true,
    draft: { dueDate, amount, ...outcome, ...(note ? { note } : {}) },
  };
}
