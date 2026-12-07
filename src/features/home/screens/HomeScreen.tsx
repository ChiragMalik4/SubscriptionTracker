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
import {
  displayDate,
  displayPeriod,
  excludedNote,
  money,
  moneyIn,
  monthLabel,
  ratesNote,
  relativeDays,
  totalText,
} from '@/lib/format';
import { useConversion } from '@/store/useExchangeRateStore';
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
  const { view: rates, foreign } = useConversion();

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

    const { monthlySpend, yearlySpend, thisMonth, lastMonth, change, trend, upcoming } = dashboard;
    const comparedSpan = displayPeriod(lastMonth.start, lastMonth.end);
    const spendExcluded = excludedNote(monthlySpend);
    const paidExcluded = excludedNote(thisMonth);
    let comparison: string;
    if (change !== null) {
      comparison = `Successful payments vs ${money(lastMonth.amount, currency)} paid ${comparedSpan}`;
    } else if (lastMonth.complete && thisMonth.complete) {
      comparison = `No payments ${comparedSpan} to compare with`;
    } else {
      // A change against a partial total would mislead.
      comparison = `${totalText(lastMonth, currency)} paid ${comparedSpan}; not compared while some amounts can’t be converted`;
    }

    return (
      <>
        <Card style={styles.summary}>
          <Text variant="bodySmall" tone="secondary">
            Your monthly spend
          </Text>
          <Text variant="display" tabular numberOfLines={1} adjustsFontSizeToFit>
            {totalText(monthlySpend, currency)}
          </Text>
          <Text variant="caption" tone="secondary">
            {`${totalText(yearlySpend, currency)} a year, averaged across billing cycles`}
          </Text>
          {spendExcluded ? (
            <Text variant="caption" tone="secondary">
              {spendExcluded}
            </Text>
          ) : null}

          {/* Recorded successful payments — a different measure from the average above. */}
          <View style={styles.charges}>
            <View style={styles.chargesRow}>
              <Text variant="bodySmall" tone="secondary" style={styles.grow}>
                {`Paid in ${monthLabel(thisMonth.start)} so far`}
              </Text>
              <Text variant="h3" tabular>
                {totalText(thisMonth, currency)}
              </Text>
              {change !== null ? (
                <ChangeBadge change={change} comparedWith="the same days last month" />
              ) : null}
            </View>
            <Text variant="caption" tone="secondary">
              {comparison}
            </Text>
            {paidExcluded ? (
              <Text variant="caption" tone="secondary">
                {paidExcluded}
              </Text>
            ) : null}
          </View>
          <View style={styles.chart}>
            <BarChart
              data={trend.map((m) => ({ label: monthLabel(m.month), value: m.amount }))}
              height={72}
              showLabels={false}
            />
          </View>
          {foreign.length > 0 ? (
            <Text variant="caption" tone="secondary" style={styles.ratesNote}>
              {ratesNote(rates)}
            </Text>
          ) : null}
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
            value={totalText(monthlySpend, currency)}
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
              upcoming.map(({ subscription, dueDate, daysUntil, overdue, converted }, index) => (
                <ListItem
                  key={subscription.id}
                  divider={index > 0}
                  leading={<Avatar name={subscription.name} />}
                  title={subscription.name}
                  caption={[
                    overdue
                      ? `Overdue since ${displayDate(dueDate)}`
                      : `Renews ${relativeDays(daysUntil)}`,
                    // Converted rows also show the price they are charged in.
                    subscription.currency !== currency
                      ? converted !== null
                        ? moneyIn(subscription.amount, subscription.currency, currency)
                        : 'not converted'
                      : null,
                  ]
                    .filter((part) => part !== null)
                    .join(' · ')}
                  trailing={
                    <Text variant="h3" tabular>
                      {converted !== null
                        ? money(converted, currency)
                        : moneyIn(subscription.amount, subscription.currency, currency)}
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
    ratesNote: {
      marginTop: theme.spacing.sm,
    },
    stats: {
      flexDirection: 'row',
      gap: theme.spacing.md,
    },
    center: {
      textAlign: 'center',
    },
  });
