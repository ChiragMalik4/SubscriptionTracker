import { StyleSheet, View } from 'react-native';

import { Button, Card, ChoiceChips, DateField, Icon, Text, TextField } from '@/components/ui';
import { nextBillingDate } from '@/domain/billing/billing';
import { compareIsoDates, isIsoDate, toIsoDate, toLocalDate } from '@/domain/date/isoDate';
import { type InitialPaymentDraft } from '@/domain/payment/payment.types';
import { type CurrencyCode } from '@/domain/money/money';
import { initialOccurrence } from '@/domain/payment/paymentSchedule';
import {
  SUBSCRIPTION_NAME_MAX_LENGTH,
  SUBSCRIPTION_NOTES_MAX_LENGTH,
} from '@/domain/subscription/subscription';
import { type SubscriptionInput } from '@/domain/subscription/subscription.types';
import { displayDate, symbolIn } from '@/lib/format';
import { useToday } from '@/lib/hooks/useToday';
import { useCurrency } from '@/store/useSettingsStore';
import { type Theme, useTheme, useThemedStyles } from '@/theme';

import {
  createInitialPaymentValues,
  INITIAL_PAYMENT_CHOICES,
  type InitialPaymentChoice,
} from '../form/paymentForm.schema';
import { type SubscriptionFormValues } from '../form/subscriptionForm.schema';
import { type ScrollIntoViewBindings } from '../hooks/useScrollIntoViewOnFocus';
import { useSubscriptionForm } from '../hooks/useSubscriptionForm';
import {
  BILLING_CYCLE_CHOICES,
  CATEGORY_CHOICES,
  CURRENCY_CHOICES,
  STATUS_CHOICES,
} from '../labels';

type SubscriptionFormProps = {
  initialValues: SubscriptionFormValues;
  submitLabel: string;
  onSubmit: (
    input: SubscriptionInput,
    initialPayment?: InitialPaymentDraft | null,
  ) => Promise<void>;
  /** Show the Active/Cancelled selector (editing only; new subscriptions start active). */
  showStatus?: boolean;
  /**
   * Ask whether the first payment was made (adding only). `onSubmit` then receives the payment
   * draft, or `null` for "not paid yet".
   */
  askInitialPayment?: boolean;
  /** Keeps the Notes field visible above the keyboard (see `SubscriptionFormScreen`). */
  notesScroll?: ScrollIntoViewBindings;
};

export function SubscriptionForm({
  initialValues,
  submitLabel,
  onSubmit,
  showStatus = false,
  askInitialPayment = false,
  notesScroll,
}: SubscriptionFormProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const today = useToday();
  const displayCurrency = useCurrency();
  const {
    values,
    errors,
    payment,
    paymentErrors,
    submitError,
    submitting,
    setField,
    setPaymentField,
    submit,
  } = useSubscriptionForm({
    initialValues,
    initialPayment: askInitialPayment
      ? { values: createInitialPaymentValues(today), today }
      : undefined,
    onSubmit,
  });

  const anchorIsValid = isIsoDate(values.anchorDate);
  const nextDate = anchorIsValid
    ? nextBillingDate(values.anchorDate, values.billingCycle, today)
    : null;
  // Amounts are typed in the subscription's own currency.
  const symbol = symbolIn(values.currency, displayCurrency);

  function chooseCurrency(currency: CurrencyCode) {
    if (currency === values.currency) return;
    setField('currency', currency);
    // An amount typed for another currency is meaningless in this one: it must be re-entered.
    setField('amount', '');
    if (payment !== null && payment.amount !== '') setPaymentField('amount', '');
  }

  // The occurrence an initial payment covers: the current billing period's.
  const firstOccurrence = anchorIsValid
    ? initialOccurrence(values.anchorDate, values.billingCycle, today)
    : null;
  const paidOnIsValid = payment !== null && isIsoDate(payment.paidOn);

  function choosePayment(choice: InitialPaymentChoice) {
    setPaymentField('choice', choice);
    if (choice !== 'paid' || payment === null) return;
    if (payment.amount === '') setPaymentField('amount', values.amount);
    if (firstOccurrence) {
      setPaymentField(
        'paidOn',
        compareIsoDates(firstOccurrence, today) <= 0 ? firstOccurrence : today,
      );
    }
  }

  return (
    <View style={styles.form} onLayout={notesScroll?.onContainerLayout}>
      <TextField
        label="Name"
        placeholder="e.g. Netflix"
        value={values.name}
        onChangeText={(text) => setField('name', text)}
        error={errors.name}
        autoCapitalize="words"
        autoCorrect={false}
        maxLength={SUBSCRIPTION_NAME_MAX_LENGTH}
      />

      <View style={styles.section}>
        <ChoiceChips
          label="Currency"
          options={CURRENCY_CHOICES}
          value={values.currency}
          onChange={chooseCurrency}
          error={errors.currency}
        />
        <Text variant="caption" tone="secondary">
          {showStatus
            ? 'Changing it clears the amount. Recorded payments keep their own currency.'
            : 'The currency you’re billed in. Changing it clears the amount.'}
        </Text>
      </View>

      <TextField
        label="Amount"
        prefix={symbol}
        placeholder="0.00"
        value={values.amount}
        onChangeText={(text) => setField('amount', text)}
        error={errors.amount}
        keyboardType="decimal-pad"
        hint="Price charged each billing cycle"
      />

      <ChoiceChips
        label="Billing cycle"
        options={BILLING_CYCLE_CHOICES}
        value={values.billingCycle}
        onChange={(cycle) => setField('billingCycle', cycle)}
        error={errors.billingCycle}
      />

      <DateField
        label="First billing date"
        value={anchorIsValid ? toLocalDate(values.anchorDate) : new Date()}
        displayValue={anchorIsValid ? displayDate(values.anchorDate) : 'Choose a date'}
        onChange={(date) => setField('anchorDate', toIsoDate(date))}
        error={errors.anchorDate}
        hint={nextDate ? `Next billing: ${displayDate(nextDate)}` : undefined}
      />

      {payment !== null ? (
        <View style={styles.section}>
          <ChoiceChips
            label="Initial payment"
            options={INITIAL_PAYMENT_CHOICES}
            value={payment.choice}
            onChange={choosePayment}
            error={paymentErrors.choice}
          />
          {firstOccurrence ? (
            <Text variant="caption" tone="secondary">
              {`For the ${displayDate(firstOccurrence)} billing date`}
            </Text>
          ) : null}
          {payment.choice === 'paid' ? (
            <>
              <DateField
                label="Paid on"
                value={paidOnIsValid ? toLocalDate(payment.paidOn) : new Date()}
                displayValue={paidOnIsValid ? displayDate(payment.paidOn) : 'Choose a date'}
                onChange={(date) => setPaymentField('paidOn', toIsoDate(date))}
                error={paymentErrors.paidOn}
              />
              <TextField
                label="Amount paid"
                prefix={symbol}
                placeholder="0.00"
                value={payment.amount}
                onChangeText={(text) => setPaymentField('amount', text)}
                error={paymentErrors.amount}
                keyboardType="decimal-pad"
              />
            </>
          ) : null}
        </View>
      ) : null}

      <ChoiceChips
        label="Category"
        options={CATEGORY_CHOICES}
        value={values.category}
        onChange={(category) => setField('category', category)}
        error={errors.category}
      />

      {showStatus ? (
        <ChoiceChips
          label="Status"
          options={STATUS_CHOICES}
          value={values.status}
          onChange={(status) => setField('status', status)}
          error={errors.status}
        />
      ) : null}

      <View onLayout={notesScroll?.onTargetLayout}>
        <TextField
          label="Notes (optional)"
          placeholder="Plan, shared with, payment method…"
          value={values.notes}
          onChangeText={(text) => setField('notes', text)}
          onFocus={notesScroll?.onFocus}
          onBlur={notesScroll?.onBlur}
          error={errors.notes}
          multiline
          maxLength={SUBSCRIPTION_NOTES_MAX_LENGTH}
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

      <Button label={submitLabel} onPress={submit} loading={submitting} fullWidth />
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    form: {
      gap: theme.spacing.xl,
    },
    section: {
      gap: theme.spacing.md,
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
