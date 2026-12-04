import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import {
  Card,
  Chip,
  EmptyState,
  IconButton,
  LoadingState,
  Screen,
  ScreenHeader,
  Text,
} from '@/components/ui';
import { nextDueDate } from '@/domain/payment/paymentSchedule';
import { useToday } from '@/lib/hooks/useToday';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { type Theme, useThemedStyles } from '@/theme';

import { SubscriptionListItem } from '../components/SubscriptionListItem';
import {
  countByStatus,
  filterAndSortSubscriptions,
  STATUS_FILTERS,
  type StatusFilter,
} from '../subscriptionList';

export function SubscriptionsScreen() {
  const router = useRouter();
  const styles = useThemedStyles(createStyles);
  const today = useToday();
  const [filter, setFilter] = useState<StatusFilter>('all');

  const subscriptions = useSubscriptionStore((s) => s.subscriptions);
  const payments = useSubscriptionStore((s) => s.payments);
  const status = useSubscriptionStore((s) => s.status);
  const error = useSubscriptionStore((s) => s.error);
  const loadIssues = useSubscriptionStore((s) => s.loadIssues);
  const hydrate = useSubscriptionStore((s) => s.hydrate);

  const addSubscription = () => router.push('/subscription/new');
  const counts = countByStatus(subscriptions);
  const visible = filterAndSortSubscriptions(subscriptions, filter, payments);

  function renderContent() {
    if (status === 'idle' || status === 'loading') {
      return <LoadingState label="Loading subscriptions…" />;
    }
    if (status === 'error') {
      return (
        <EmptyState
          tone="danger"
          icon="cloud-offline-outline"
          title="Couldn't load your subscriptions"
          message={error ?? 'Something went wrong while reading saved data.'}
          action={{ label: 'Try again', onPress: () => void hydrate() }}
        />
      );
    }
    if (subscriptions.length === 0) {
      return (
        <EmptyState
          icon="calendar-outline"
          title="No subscriptions yet"
          message="Add your first subscription to track what you pay and when it renews."
          action={{ label: 'Add subscription', onPress: addSubscription }}
        />
      );
    }
    return (
      <>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chips}
        >
          {STATUS_FILTERS.map(({ value, label }) => (
            <Chip
              key={value}
              label={label}
              count={counts[value]}
              selected={filter === value}
              onPress={() => setFilter(value)}
            />
          ))}
        </ScrollView>

        {visible.length > 0 ? (
          <Card padding="none">
            {visible.map((subscription, index) => (
              <SubscriptionListItem
                key={subscription.id}
                subscription={subscription}
                nextDue={nextDueDate(subscription, payments)}
                today={today}
                divider={index > 0}
                onPress={() =>
                  router.push({ pathname: '/subscription/[id]', params: { id: subscription.id } })
                }
              />
            ))}
          </Card>
        ) : (
          <Card>
            <Text variant="bodySmall" tone="secondary" style={styles.center}>
              {`No ${filter} subscriptions.`}
            </Text>
          </Card>
        )}
      </>
    );
  }

  return (
    <Screen>
      <ScreenHeader
        title="Subscriptions"
        actions={
          <>
            {/* Search arrives in Phase 5. */}
            <IconButton icon="search-outline" accessibilityLabel="Search subscriptions" />
            <IconButton
              icon="add"
              variant="primary"
              accessibilityLabel="Add subscription"
              onPress={addSubscription}
            />
          </>
        }
      />

      {loadIssues.length > 0 ? (
        <Card>
          <Text variant="bodySmall" tone="secondary">
            Some saved data couldn&apos;t be read. A backup copy was kept, and everything readable
            is shown below.
          </Text>
        </Card>
      ) : null}

      {renderContent()}
    </Screen>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    chips: {
      gap: theme.spacing.sm,
    },
    center: {
      textAlign: 'center',
    },
  });
