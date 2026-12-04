import { useState } from 'react';

import { type IsoDate } from '@/domain/date/isoDate';
import { type InitialPaymentDraft } from '@/domain/payment/payment.types';
import { type SubscriptionInput } from '@/domain/subscription/subscription.types';

import {
  type InitialPaymentFormErrors,
  type InitialPaymentFormValues,
  validateInitialPaymentForm,
} from '../form/paymentForm.schema';
import {
  type SubscriptionFormErrors,
  type SubscriptionFormField,
  type SubscriptionFormValues,
  validateSubscriptionForm,
} from '../form/subscriptionForm.schema';

type Options = {
  initialValues: SubscriptionFormValues;
  /** The add form's initial-payment section; validated together with the subscription. */
  initialPayment?: { values: InitialPaymentFormValues; today: IsoDate } | undefined;
  /**
   * Persists the validated input (and, with the initial-payment section, the payment draft or
   * `null` for "not paid yet"). Throwing shows the message as a form-level error.
   */
  onSubmit: (
    input: SubscriptionInput,
    initialPayment?: InitialPaymentDraft | null,
  ) => Promise<void>;
};

export function useSubscriptionForm({ initialValues, initialPayment, onSubmit }: Options) {
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState<SubscriptionFormErrors>({});
  const [payment, setPayment] = useState(initialPayment?.values ?? null);
  const [paymentErrors, setPaymentErrors] = useState<InitialPaymentFormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function setField<F extends SubscriptionFormField>(field: F, value: SubscriptionFormValues[F]) {
    setValues((current) => ({ ...current, [field]: value }));
    // Editing a field clears its error until the next submit.
    setErrors(({ [field]: _cleared, ...rest }) => rest);
  }

  function setPaymentField<F extends keyof InitialPaymentFormValues>(
    field: F,
    value: InitialPaymentFormValues[F],
  ) {
    setPayment((current) => (current ? { ...current, [field]: value } : current));
    setPaymentErrors(({ [field]: _cleared, ...rest }) => rest);
  }

  async function submit(): Promise<void> {
    if (submitting) return;
    const result = validateSubscriptionForm(values);
    const paymentResult =
      payment && initialPayment ? validateInitialPaymentForm(payment, initialPayment.today) : null;

    setErrors(result.success ? {} : result.errors);
    setPaymentErrors(paymentResult && !paymentResult.success ? paymentResult.errors : {});
    if (!result.success || (paymentResult && !paymentResult.success)) return;

    setSubmitError(null);
    setSubmitting(true);
    try {
      if (paymentResult) {
        await onSubmit(result.input, paymentResult.draft);
      } else {
        await onSubmit(result.input);
      }
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : 'Something went wrong. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return {
    values,
    errors,
    payment,
    paymentErrors,
    submitError,
    submitting,
    setField,
    setPaymentField,
    submit,
  };
}
