import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import {
  Avatar,
  BarChart,
  Card,
  ChangeBadge,
  EmptyState,
  ListItem,
  LoadingState,
  Screen,
  SectionHeader,
  Text,
} from '@/components/ui';
import { displayDate, displayPeriod, money, monthLabel, relativeDays } from '@/lib/format';
import { useCurrency } from '@/store/useSettingsStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { type Theme, useThemedStyles } from '@/theme';

import { StatCard } from '../components/StatCard';
import { UPCOMING_WINDOW_DAYS } from '../dashboard';
import { getGreeting } from '../greeting';
import { useDashboard } from '../hooks/useDashboard';

export function HomeScreen() {
  const router = useRouter();
  const currency = useCurrency();
  const styles = useThemedStyles(createStyles);
  const greeting = getGreeting(new Date().getHours());

  const status = useSubscriptionStore((s) => s.status);
  const error = useSubscriptionStore((s) => s.error);
  const hydrate = useSubscriptionStore((s) => s.hydrate);
  const hasSubscriptions = useSubscriptionStore((s) => s.subscriptions.length > 0);
  const dashboard = useDashboard();

  function renderContent() {
    if (status === 'idle' || status === 'loading') {
      return <LoadingState label="Loading your dashboard…" />;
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
    if (!hasSubscriptions) {
      return (
        <EmptyState
          icon="wallet-outline"
          title="Nothing to track yet"
          message="Add a subscription to see your spending and upcoming renewals here."
          action={{ label: 'Add subscription', onPress: () => router.push('/subscription/new') }}
        />
      );
    }

    const { thisMonth, lastMonth, change, trend, upcoming } = dashboard;
    const comparedSpan = displayPeriod(lastMonth.start, lastMonth.end);

    return (
      <>
        <Card style={styles.summary}>
          <Text variant="bodySmall" tone="secondary">
            Your monthly spend
          </Text>
          <Text variant="display" tabular numberOfLines={1} adjustsFontSizeToFit>
            {money(dashboard.monthlySpend, currency)}
          </Text>
          <Text variant="caption" tone="secondary">
            {`${money(dashboard.yearlySpend, currency)} a year, averaged across billing cycles`}
          </Text>

          {/* Recorded successful payments — a different measure from the average above. */}
          <View style={styles.charges}>
            <View style={styles.chargesRow}>
              <Text variant="bodySmall" tone="secondary" style={styles.grow}>
                {`Paid in ${monthLabel(thisMonth.start)} so far`}
              </Text>
              <Text variant="h3" tabular>
                {money(thisMonth.amount, currency)}
              </Text>
              {change !== null ? (
                <ChangeBadge change={change} comparedWith="the same days last month" />
              ) : null}
            </View>
            <Text variant="caption" tone="secondary">
              {change !== null
                ? `Successful payments vs ${money(lastMonth.amount, currency)} paid ${comparedSpan}`
                : `No payments ${comparedSpan} to compare with`}
            </Text>
          </View>
          <View style={styles.chart}>
            <BarChart
              data={trend.map((m) => ({ label: monthLabel(m.month), value: m.amount }))}
              height={72}
              showLabels={false}
            />
          </View>
        </Card>

        <View style={styles.stats}>
          <StatCard
            icon="calendar-outline"
            label="Active subscriptions"
            value={String(dashboard.activeCount)}
          />
          <StatCard
            icon="wallet-outline"
            label="Monthly spend"
            value={money(dashboard.monthlySpend, currency)}
          />
        </View>

        <View>
          <SectionHeader
            title="Upcoming renewals"
            actionLabel="See all"
            onActionPress={() => router.navigate('/subscriptions')}
          />
          <Card padding={upcoming.length > 0 ? 'none' : 'default'}>
            {upcoming.length > 0 ? (
              upcoming.map(({ subscription, dueDate, daysUntil, overdue }, index) => (
                <ListItem
                  key={subscription.id}
                  divider={index > 0}
                  leading={<Avatar name={subscription.name} />}
                  title={subscription.name}
                  caption={
                    overdue
                      ? `Overdue since ${displayDate(dueDate)}`
                      : `Renews ${relativeDays(daysUntil)}`
                  }
                  trailing={
                    <Text variant="h3" tabular>
                      {money(subscription.amount, currency)}
                    </Text>
                  }
                  onPress={() =>
                    router.push({
                      pathname: '/subscription/[id]',
                      params: { id: subscription.id },
                    })
                  }
                />
              ))
            ) : (
              <Text variant="bodySmall" tone="secondary" style={styles.center}>
                {`No renewals due in the next ${UPCOMING_WINDOW_DAYS} days.`}
              </Text>
            )}
          </Card>
        </View>
      </>
    );
  }

  return (
    <Screen>
      <Text variant="h1" accessibilityRole="header">
        {greeting}
      </Text>
      {renderContent()}
    </Screen>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    summary: {
      gap: theme.spacing.xs,
    },
    charges: {
      marginTop: theme.spacing.md,
      gap: theme.spacing.xs,
    },
    chargesRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
    },
    grow: {
      flex: 1,
    },
    chart: {
      marginTop: theme.spacing.md,
    },
    stats: {
      flexDirection: 'row',
      gap: theme.spacing.md,
    },
    center: {
      textAlign: 'center',
    },
  });
