import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { type Edge } from 'react-native-safe-area-context';

import {
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  IconButton,
  ListItem,
  LoadingState,
  Screen,
  SectionHeader,
  Text,
} from '@/components/ui';
import { BILLING_CYCLE_LABELS, normalizeCost } from '@/domain/billing/billing';
import { convertAmount } from '@/domain/money/exchange';
import { daysBetween } from '@/domain/date/isoDate';
import { paymentDate } from '@/domain/payment/payment';
import { type Payment } from '@/domain/payment/payment.types';
import { nextDueDate } from '@/domain/payment/paymentSchedule';
import { CATEGORY_LABELS } from '@/domain/subscription/subscription';
import { displayDate, money, moneyIn, ratesNote, relativeDays } from '@/lib/format';
import { useToday } from '@/lib/hooks/useToday';
import { goBackOrHome } from '@/lib/navigation';
import { useConversion } from '@/store/useExchangeRateStore';
import { useCurrency } from '@/store/useSettingsStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { type Theme, useThemedStyles } from '@/theme';

import { ReminderStatus } from '../components/ReminderStatus';
import { usePayments } from '../hooks/usePayments';
import { useSubscription } from '../hooks/useSubscription';
import { approximately, convertedCost, pricePerCycle } from '../labels';

const STACK_EDGES: readonly Edge[] = ['left', 'right', 'bottom'];

/** `id` is `null` when the route param is malformed: shown as not found. */
export function SubscriptionDetailsScreen({ id }: { id: string | null }) {
  const router = useRouter();
  const styles = useThemedStyles(createStyles);
  const today = useToday();
  const currency = useCurrency();
  const { conversion, view: rates } = useConversion();
  const { subscription, isLoading } = useSubscription(id);
  const updateSubscription = useSubscriptionStore((s) => s.updateSubscription);
  const removeSubscription = useSubscriptionStore((s) => s.removeSubscription);
  const removeFromList = useSubscriptionStore((s) => s.removeFromList);
  const removePayment = useSubscriptionStore((s) => s.removePayment);
  const { payments, history } = usePayments(id);
  // The action taking this subscription away (the screen then goes back).
  const [leaving, setLeaving] = useState<'delete' | 'remove' | null>(null);
  const [cancelling, setCancelling] = useState(false);

  if (isLoading) {
    return (
      <Screen edges={STACK_EDGES}>
        <LoadingState />
      </Screen>
    );
  }

  if (!subscription) {
    // Right after a successful delete or removal the record is gone while navigation goes back.
    if (leaving) return <Screen edges={STACK_EDGES}>{null}</Screen>;
    return (
      <Screen edges={STACK_EDGES}>
        <EmptyState
          icon="help-circle-outline"
          title="Subscription not found"
          message="It may have been deleted."
          action={{ label: 'Go back', onPress: () => goBackOrHome(router) }}
        />
      </Screen>
    );
  }

  const { name, amount, billingCycle, anchorDate, category, status, notes } = subscription;
  const own = subscription.currency;
  const monthly = convertedCost(subscription, 'month', conversion);
  const yearly = convertedCost(subscription, 'year', conversion);
  // Amounts here are in the subscription's (or payment's) own currency; other currencies also
  // show their value in the display currency.
  const involvesConversion =
    own !== currency || history.some((payment) => payment.currency !== currency);
  const convertedPrice = convertAmount(amount, own, conversion);
  const isActive = status === 'active';
  // Next unpaid occurrence (null when cancelled). Recording a payment moves it on.
  const nextDue = nextDueDate(subscription, payments);
  const daysUntilDue = nextDue === null ? 0 : daysBetween(today, nextDue);

  // Cancelling only changes the status: payments are untouched and keep counting as history.
  const cancelSubscription = async () => {
    setCancelling(true);
    try {
      await updateSubscription(subscription.id, { status: 'cancelled' });
    } catch (error) {
      Alert.alert('Couldn’t cancel', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setCancelling(false);
    }
  };

  const confirmCancel = () => {
    Alert.alert(
      `Cancel ${name}?`,
      'Are you sure you want to cancel this subscription? It will move to Cancelled. Your payment history will be preserved.',
      [
        { text: 'Keep subscription', style: 'cancel' },
        { text: 'Cancel subscription', style: 'destructive', onPress: cancelSubscription },
      ],
    );
  };

  const leave = async (action: 'delete' | 'remove') => {
    setLeaving(action);
    try {
      if (action === 'delete') await removeSubscription(subscription.id);
      else await removeFromList(subscription.id);
      router.back();
    } catch (error) {
      setLeaving(null);
      Alert.alert(
        action === 'delete' ? 'Couldn’t delete' : 'Couldn’t remove',
        error instanceof Error ? error.message : 'Please try again.',
      );
    }
  };
  const deleteSubscription = () => leave('delete');
  const removeSubscriptionFromList = () => leave('remove');

  const records = `${history.length} ${history.length === 1 ? 'payment record' : 'payment records'}`;

  const confirmDeletePayment = (payment: Payment) => {
    Alert.alert(
      'Delete this payment?',
      'It is removed from your history and spending. You can record it again.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await removePayment(payment.id);
            } catch (error) {
              Alert.alert(
                'Couldn’t delete',
                error instanceof Error ? error.message : 'Please try again.',
              );
            }
          },
        },
      ],
    );
  };

  const confirmDelete = () => {
    Alert.alert(
      `Permanently delete ${name}?`,
      `This permanently deletes the subscription and all of its historical payment records ` +
        `(${records}), which will no longer count in Insights. ` +
        (isActive
          ? 'To keep the history, cancel it instead. '
          : 'To keep the history, remove it from the list instead. ') +
        'This can’t be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        // Pass the async handler itself (RN ignores the returned promise; tests can await it).
        { text: 'Delete permanently', style: 'destructive', onPress: deleteSubscription },
      ],
    );
  };

  // Cancelled only: the subscription leaves the list, its payments stay as history.
  const confirmRemove = () => {
    Alert.alert(
      `Remove ${name} from the list?`,
      `It will no longer appear in your subscriptions. Its ${records} stay in your payment ` +
        'history and keep counting in Insights. This can’t be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Remove from list', style: 'destructive', onPress: removeSubscriptionFromList },
      ],
    );
  };

  return (
    <Screen edges={STACK_EDGES}>
      <Stack.Screen options={{ title: name }} />

      <Card style={styles.hero}>
        <Avatar name={name} size="lg" />
        <View style={styles.heroText}>
          <Text variant="h2" numberOfLines={2}>
            {name}
          </Text>
          <Text variant="bodySmall" tone="secondary">
            {CATEGORY_LABELS[category]}
          </Text>
        </View>
        <Badge label={isActive ? 'Active' : 'Cancelled'} tone={isActive ? 'success' : 'accent'} />
      </Card>

      <Card style={styles.price}>
        <Text variant="bodySmall" tone="secondary">
          {`${BILLING_CYCLE_LABELS[billingCycle]} price`}
        </Text>
        <Text variant="display" tabular numberOfLines={1} adjustsFontSizeToFit>
          {moneyIn(amount, own, currency)}
        </Text>
        {own !== currency ? (
          <Text variant="bodySmall" tone="secondary">
            {convertedPrice !== null
              ? `≈ ${money(convertedPrice, currency)}`
              : 'Not converted: no exchange rate yet'}
          </Text>
        ) : null}
        {nextDue !== null ? (
          <Text variant="bodySmall" tone={daysUntilDue < 0 ? 'danger' : 'secondary'}>
            {daysUntilDue < 0
              ? `Payment overdue since ${displayDate(nextDue)}`
              : `Next payment due ${displayDate(nextDue)} · ${relativeDays(daysUntilDue)}`}
          </Text>
        ) : null}
      </Card>

      <Card padding="none">
        <ListItem title="Billing" subtitle={pricePerCycle(amount, billingCycle, own, currency)} />
        <ListItem divider title="First billing date" subtitle={displayDate(anchorDate)} />
        <ListItem
          divider
          title="Monthly cost"
          subtitle={
            moneyIn(normalizeCost(amount, billingCycle, 'month'), own, currency) +
            approximately(monthly, own, currency)
          }
        />
        <ListItem
          divider
          title="Yearly cost"
          subtitle={
            moneyIn(normalizeCost(amount, billingCycle, 'year'), own, currency) +
            approximately(yearly, own, currency)
          }
        />
        {notes ? <ListItem divider title="Notes" subtitle={notes} /> : null}
      </Card>

      <View>
        <SectionHeader title="Payments" />
        <Card padding={history.length > 0 ? 'none' : 'default'}>
          {history.length > 0 ? (
            history.map((payment, index) => (
              <ListItem
                key={payment.id}
                divider={index > 0}
                title={
                  moneyIn(payment.amount, payment.currency, currency) +
                  approximately(
                    convertAmount(payment.amount, payment.currency, conversion),
                    payment.currency,
                    currency,
                  )
                }
                subtitle={
                  payment.status === 'paid'
                    ? `Paid ${displayDate(paymentDate(payment))}`
                    : `Failed attempt ${displayDate(paymentDate(payment))}`
                }
                caption={
                  `For the ${displayDate(payment.dueDate)} billing date` +
                  (payment.note ? ` · ${payment.note}` : '')
                }
                trailing={
                  <View style={styles.paymentTrailing}>
                    <Badge
                      label={payment.status === 'paid' ? 'Paid' : 'Failed'}
                      tone={payment.status === 'paid' ? 'success' : 'accent'}
                    />
                    <IconButton
                      icon="trash-outline"
                      accessibilityLabel={`Delete payment of ${displayDate(paymentDate(payment))}`}
                      onPress={() => confirmDeletePayment(payment)}
                    />
                  </View>
                }
              />
            ))
          ) : (
            <Text variant="bodySmall" tone="secondary" style={styles.center}>
              No payments recorded yet.
            </Text>
          )}
        </Card>
        {involvesConversion ? (
          <Text variant="caption" tone="secondary" style={styles.ratesNote}>
            {ratesNote(rates)}
          </Text>
        ) : null}
      </View>

      {isActive ? (
        <View>
          <SectionHeader title="Reminders" />
          <ReminderStatus subscription={subscription} payments={payments} />
        </View>
      ) : null}

      <View style={styles.actions}>
        {isActive ? (
          <Button
            label="Record payment"
            icon="card-outline"
            fullWidth
            onPress={() =>
              router.push({
                pathname: '/subscription/[id]/payment',
                params: { id: subscription.id },
              })
            }
          />
        ) : null}
        <Button
          label="Edit subscription"
          icon="create-outline"
          variant="secondary"
          fullWidth
          onPress={() =>
            router.push({ pathname: '/subscription/[id]/edit', params: { id: subscription.id } })
          }
        />
        {isActive ? (
          <Button
            label="Cancel subscription"
            icon="close-circle-outline"
            variant="secondary"
            fullWidth
            loading={cancelling}
            onPress={confirmCancel}
          />
        ) : null}
        {isActive ? null : (
          <Button
            label="Remove subscription from the list"
            icon="remove-circle-outline"
            variant="secondary"
            fullWidth
            loading={leaving === 'remove'}
            disabled={leaving !== null}
            onPress={confirmRemove}
          />
        )}
        <Button
          label="Permanently delete subscription"
          icon="trash-outline"
          variant="danger"
          fullWidth
          loading={leaving === 'delete'}
          disabled={leaving !== null}
          onPress={confirmDelete}
        />
      </View>
    </Screen>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    hero: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.md,
    },
    heroText: {
      flex: 1,
      gap: 2,
    },
    price: {
      gap: theme.spacing.xs,
    },
    actions: {
      gap: theme.spacing.md,
    },
    ratesNote: {
      marginTop: theme.spacing.sm,
    },
    paymentTrailing: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.xs,
    },
    center: {
      textAlign: 'center',
    },
  });
