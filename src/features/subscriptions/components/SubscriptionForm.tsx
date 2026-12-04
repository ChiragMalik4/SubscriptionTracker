import { StyleSheet, View } from 'react-native';

import { Button, Card, ChoiceChips, DateField, Icon, Text, TextField } from '@/components/ui';
import { nextBillingDate } from '@/domain/billing/billing';
import { isIsoDate, toIsoDate, toLocalDate } from '@/domain/date/isoDate';
import {
  SUBSCRIPTION_NAME_MAX_LENGTH,
  SUBSCRIPTION_NOTES_MAX_LENGTH,
} from '@/domain/subscription/subscription';
import { type SubscriptionInput } from '@/domain/subscription/subscription.types';
import { displayDate } from '@/lib/format';
import { useToday } from '@/lib/hooks/useToday';
import { type Theme, useTheme, useThemedStyles } from '@/theme';

import { type SubscriptionFormValues } from '../form/subscriptionForm.schema';
import { type ScrollIntoViewBindings } from '../hooks/useScrollIntoViewOnFocus';
import { useSubscriptionForm } from '../hooks/useSubscriptionForm';
import { BILLING_CYCLE_CHOICES, CATEGORY_CHOICES, STATUS_CHOICES } from '../labels';

type SubscriptionFormProps = {
  initialValues: SubscriptionFormValues;
  submitLabel: string;
  onSubmit: (input: SubscriptionInput) => Promise<void>;
  /** Show the Active/Cancelled selector (editing only; new subscriptions start active). */
  showStatus?: boolean;
  /** Keeps the Notes field visible above the keyboard (see `SubscriptionFormScreen`). */
  notesScroll?: ScrollIntoViewBindings;
};

export function SubscriptionForm({
  initialValues,
  submitLabel,
  onSubmit,
  showStatus = false,
  notesScroll,
}: SubscriptionFormProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const today = useToday();
  const { values, errors, submitError, submitting, setField, submit } = useSubscriptionForm({
    initialValues,
    onSubmit,
  });

  const anchorIsValid = isIsoDate(values.anchorDate);
  const nextDate = anchorIsValid
    ? nextBillingDate(values.anchorDate, values.billingCycle, today)
    : null;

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

      <TextField
        label="Amount"
        prefix="₹"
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
    submitError: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
    },
    submitErrorText: {
      flex: 1,
    },
  });
