import { useState } from 'react';

import { type SubscriptionInput } from '@/domain/subscription/subscription.types';

import {
  type SubscriptionFormErrors,
  type SubscriptionFormField,
  type SubscriptionFormValues,
  validateSubscriptionForm,
} from '../form/subscriptionForm.schema';

type Options = {
  initialValues: SubscriptionFormValues;
  /** Persists the validated input. Throwing shows the message as a form-level error. */
  onSubmit: (input: SubscriptionInput) => Promise<void>;
};

export function useSubscriptionForm({ initialValues, onSubmit }: Options) {
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState<SubscriptionFormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function setField<F extends SubscriptionFormField>(field: F, value: SubscriptionFormValues[F]) {
    setValues((current) => ({ ...current, [field]: value }));
    // Editing a field clears its error until the next submit.
    setErrors(({ [field]: _cleared, ...rest }) => rest);
  }

  async function submit(): Promise<void> {
    if (submitting) return;
    const result = validateSubscriptionForm(values);
    if (!result.success) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    setSubmitError(null);
    setSubmitting(true);
    try {
      await onSubmit(result.input);
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : 'Something went wrong. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return { values, errors, submitError, submitting, setField, submit };
}
