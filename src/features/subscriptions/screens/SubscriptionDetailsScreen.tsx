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
  ListItem,
  LoadingState,
  Screen,
  Text,
} from '@/components/ui';
import { BILLING_CYCLE_LABELS, nextBillingDate, normalizeCost } from '@/domain/billing/billing';
import { daysBetween } from '@/domain/date/isoDate';
import { CATEGORY_LABELS } from '@/domain/subscription/subscription';
import { displayDate, money, relativeDays } from '@/lib/format';
import { useToday } from '@/lib/hooks/useToday';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { type Theme, useThemedStyles } from '@/theme';

import { useSubscription } from '../hooks/useSubscription';
import { pricePerCycle } from '../labels';

const STACK_EDGES: readonly Edge[] = ['left', 'right', 'bottom'];

export function SubscriptionDetailsScreen({ id }: { id: string }) {
  const router = useRouter();
  const styles = useThemedStyles(createStyles);
  const today = useToday();
  const { subscription, isLoading } = useSubscription(id);
  const removeSubscription = useSubscriptionStore((s) => s.removeSubscription);
  const [deleting, setDeleting] = useState(false);

  if (isLoading) {
    return (
      <Screen edges={STACK_EDGES}>
        <LoadingState />
      </Screen>
    );
  }

  if (!subscription) {
    // Right after a successful delete the record is gone while navigation goes back.
    if (deleting) return <Screen edges={STACK_EDGES}>{null}</Screen>;
    return (
      <Screen edges={STACK_EDGES}>
        <EmptyState
          icon="help-circle-outline"
          title="Subscription not found"
          message="It may have been deleted."
          action={{ label: 'Go back', onPress: () => router.back() }}
        />
      </Screen>
    );
  }

  const { name, amount, billingCycle, anchorDate, category, status, notes } = subscription;
  const isActive = status === 'active';
  const nextDate = nextBillingDate(anchorDate, billingCycle, today);

  const deleteSubscription = async () => {
    setDeleting(true);
    try {
      await removeSubscription(id);
      router.back();
    } catch (error) {
      setDeleting(false);
      Alert.alert('Couldn’t delete', error instanceof Error ? error.message : 'Please try again.');
    }
  };

  const confirmDelete = () => {
    Alert.alert(`Delete ${name}?`, 'This removes it from SubTrack. This can’t be undone.', [
      { text: 'Cancel', style: 'cancel' },
      // Pass the async handler itself (RN ignores the returned promise; tests can await it).
      { text: 'Delete', style: 'destructive', onPress: deleteSubscription },
    ]);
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
          {money(amount)}
        </Text>
        {isActive ? (
          <Text variant="bodySmall" tone="secondary">
            {`Next billing ${displayDate(nextDate)} · ${relativeDays(daysBetween(today, nextDate))}`}
          </Text>
        ) : null}
      </Card>

      <Card padding="none">
        <ListItem title="Billing" subtitle={pricePerCycle(amount, billingCycle)} />
        <ListItem divider title="First billing date" subtitle={displayDate(anchorDate)} />
        <ListItem
          divider
          title="Monthly cost"
          subtitle={money(normalizeCost(amount, billingCycle, 'month'))}
        />
        <ListItem
          divider
          title="Yearly cost"
          subtitle={money(normalizeCost(amount, billingCycle, 'year'))}
        />
        {notes ? <ListItem divider title="Notes" subtitle={notes} /> : null}
      </Card>

      <View style={styles.actions}>
        <Button
          label="Edit subscription"
          icon="create-outline"
          fullWidth
          onPress={() => router.push({ pathname: '/subscription/[id]/edit', params: { id } })}
        />
        <Button
          label="Delete subscription"
          icon="trash-outline"
          variant="danger"
          fullWidth
          loading={deleting}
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
  });
