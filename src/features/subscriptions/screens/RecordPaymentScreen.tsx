import { useRouter } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  Button,
  Card,
  ChoiceChips,
  DateField,
  EmptyState,
  Icon,
  LoadingState,
  Screen,
  Text,
  TextField,
} from '@/components/ui';
import { type IsoDate, isIsoDate, toIsoDate, toLocalDate } from '@/domain/date/isoDate';
import { PAYMENT_NOTE_MAX_LENGTH } from '@/domain/payment/payment';
import { type PaymentDraft } from '@/domain/payment/payment.types';
import { payableOccurrences } from '@/domain/payment/paymentSchedule';
import { type Subscription } from '@/domain/subscription/subscription.types';
import { displayDate, symbolIn } from '@/lib/format';
import { useToday } from '@/lib/hooks/useToday';
import { goBackOrHome } from '@/lib/navigation';
import { useCurrency } from '@/store/useSettingsStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { type Theme, useTheme, useThemedStyles } from '@/theme';

import {
  createPaymentFormValues,
  PAYMENT_STATUS_CHOICES,
  type PaymentFormErrors,
  type PaymentFormValues,
  validatePaymentForm,
} from '../form/paymentForm.schema';
import { usePayments } from '../hooks/usePayments';
import { useScrollIntoViewOnFocus } from '../hooks/useScrollIntoViewOnFocus';
import { useSubscription } from '../hooks/useSubscription';

/**
 * Records a successful or failed payment for one billing occurrence of a subscription. `id` is
 * `null` when the route param is malformed: shown as not found.
 */
export function RecordPaymentScreen({ id }: { id: string | null }) {
  const router = useRouter();
  const today = useToday();
  const { subscription, isLoading } = useSubscription(id);
  const { payments } = usePayments(id);

  if (isLoading) {
    return (
      <Screen edges={['left', 'right', 'bottom']}>
        <LoadingState />
      </Screen>
    );
  }

  const occurrences = subscription ? payableOccurrences(subscription, payments, today) : [];
  if (!subscription || occurrences.length === 0) {
    return (
      <Screen edges={['left', 'right', 'bottom']}>
        <EmptyState
          icon="help-circle-outline"
          title={subscription ? 'Nothing to record' : 'Subscription not found'}
          message={
            subscription
              ? 'Cancelled subscriptions have no renewals to pay.'
              : 'It may have been deleted.'
          }
          action={{ label: 'Go back', onPress: () => goBackOrHome(router) }}
        />
      </Screen>
    );
  }

  return (
    <PaymentForm
      subscription={subscription}
      occurrences={occurrences}
      today={today}
      onSaved={() => router.back()}
    />
  );
}

type PaymentFormProps = {
  subscription: Subscription;
  /** Payable occurrences, oldest first; the first is the next due date. */
  occurrences: readonly IsoDate[];
  today: IsoDate;
  onSaved: () => void;
};

function PaymentForm({ subscription, occurrences, today, onSaved }: PaymentFormProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const headerHeight = useHeaderHeight();
  const noteScroll = useScrollIntoViewOnFocus({ margin: theme.spacing.lg });
  const recordPayment = useSubscriptionStore((s) => s.recordPayment);
  // Payments are recorded in the subscription's own currency.
  const symbol = symbolIn(subscription.currency, useCurrency());

  const [values, setValues] = useState<PaymentFormValues>(() =>
    // `occurrences` is never empty here (the screen shows an empty state instead).
    createPaymentFormValues(occurrences[0]!, subscription.amount, today),
  );
  const [errors, setErrors] = useState<PaymentFormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function setField<F extends keyof PaymentFormValues>(field: F, value: PaymentFormValues[F]) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors(({ [field]: _cleared, ...rest }) => rest);
  }

  async function submit() {
    if (submitting) return;
    const result = validatePaymentForm(values, today);
    if (!result.success) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    setSubmitError(null);
    setSubmitting(true);
    try {
      await save(result.draft);
    } finally {
      setSubmitting(false);
    }
  }

  async function save(draft: PaymentDraft) {
    try {
      await recordPayment(subscription.id, draft);
      onSaved();
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Please try again.');
    }
  }

  const dateIsValid = isIsoDate(values.date);
  const occurrenceChoices = occurrences.map((date) => ({ value: date, label: displayDate(date) }));

  return (
    <Screen
      edges={['left', 'right', 'bottom']}
      keyboardAvoiding
      keyboardVerticalOffset={headerHeight}
      scrollRef={noteScroll.scrollRef}
      onScrollLayout={noteScroll.onScrollLayout}
    >
      <View style={styles.form} onLayout={noteScroll.bindings.onContainerLayout}>
        <Text variant="h3">{subscription.name}</Text>

        <ChoiceChips
          label="Billing date"
          options={occurrenceChoices}
          value={values.dueDate}
          onChange={(dueDate) => setField('dueDate', dueDate)}
          error={errors.dueDate}
        />

        <ChoiceChips
          label="Status"
          options={PAYMENT_STATUS_CHOICES}
          value={values.status}
          onChange={(status) => setField('status', status)}
          error={errors.status}
        />

        <DateField
          label={values.status === 'paid' ? 'Paid on' : 'Attempted on'}
          value={dateIsValid ? toLocalDate(values.date) : new Date()}
          displayValue={dateIsValid ? displayDate(values.date) : 'Choose a date'}
          onChange={(date) => setField('date', toIsoDate(date))}
          error={errors.date}
          hint={
            values.status === 'failed'
              ? 'Failed attempts are kept in the history but never count as spending.'
              : undefined
          }
        />

        <TextField
          label="Amount"
          prefix={symbol}
          placeholder="0.00"
          value={values.amount}
          onChangeText={(text) => setField('amount', text)}
          error={errors.amount}
          keyboardType="decimal-pad"
        />

        <View onLayout={noteScroll.bindings.onTargetLayout}>
          <TextField
            label="Note (optional)"
            placeholder="Card, UPI, reference…"
            value={values.note}
            onChangeText={(text) => setField('note', text)}
            onFocus={noteScroll.bindings.onFocus}
            onBlur={noteScroll.bindings.onBlur}
            error={errors.note}
            maxLength={PAYMENT_NOTE_MAX_LENGTH}
          />
        </View>

        {submitError ? (
          <Card style={styles.submitError}>
            <Icon name="alert-circle-outline" size="md" color={theme.colors.danger} />
            <Text variant="bodySmall" tone="danger" style={styles.submitErrorText}>
              {`Couldn't save: ${submitError}`}
            </Text>
          </Card>
        ) : null}

        <Button label="Save payment" onPress={submit} loading={submitting} fullWidth />
      </View>
    </Screen>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    form: {
      gap: theme.spacing.xl,
    },
    submitError: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
    },
    submitErrorText: {
      flex: 1,
    },
  });
