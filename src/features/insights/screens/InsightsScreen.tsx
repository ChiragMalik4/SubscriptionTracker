import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import {
  BarChart,
  Card,
  ChangeBadge,
  Chip,
  EmptyState,
  LoadingState,
  ProgressBar,
  Screen,
  ScreenHeader,
  SectionHeader,
  Text,
} from '@/components/ui';
import { type MonthlyCharges } from '@/domain/subscription/spending';
import { CATEGORY_LABELS } from '@/domain/subscription/subscription';
import { displayDate, money, monthLabel } from '@/lib/format';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { type Theme, useThemedStyles } from '@/theme';

import { useInsights } from '../hooks/useInsights';
import { INSIGHTS_RANGES, type InsightsRange } from '../insights';

/** Month bars; more than six bars use initials so labels fit narrow screens. */
const toBars = (series: readonly MonthlyCharges[]) =>
  series.map((m) => ({
    label: monthLabel(m.month, series.length > 6 ? 'narrow' : 'short'),
    value: m.amount,
  }));

export function InsightsScreen() {
  const router = useRouter();
  const styles = useThemedStyles(createStyles);
  const [range, setRange] = useState<InsightsRange>('month');

  const status = useSubscriptionStore((s) => s.status);
  const error = useSubscriptionStore((s) => s.error);
  const hydrate = useSubscriptionStore((s) => s.hydrate);
  const hasSubscriptions = useSubscriptionStore((s) => s.subscriptions.length > 0);
  const insights = useInsights(range);

  function renderContent() {
    if (status === 'idle' || status === 'loading') {
      return <LoadingState label="Loading insights…" />;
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
          icon="pie-chart-outline"
          title="No insights yet"
          message="Add subscriptions to see where your money goes each month."
          action={{ label: 'Add subscription', onPress: () => router.push('/subscription/new') }}
        />
      );
    }

    const { months, current, total, previousTotal, change, categories } = insights;
    const previousLabel = months === 1 ? 'the previous month' : `the previous ${months} months`;

    return (
      <>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chips}
          accessibilityRole="radiogroup"
          accessibilityLabel="Date range"
        >
          {INSIGHTS_RANGES.map((option) => (
            <Chip
              key={option.value}
              label={option.label}
              selected={option.value === range}
              onPress={() => setRange(option.value)}
            />
          ))}
        </ScrollView>

        <Card style={styles.gap}>
          <Text variant="bodySmall" tone="secondary">
            Total charged
          </Text>
          <View style={styles.amountRow}>
            <Text variant="display" tabular numberOfLines={1} adjustsFontSizeToFit>
              {money(total)}
            </Text>
            {change !== null ? <ChangeBadge change={change} comparedWith={previousLabel} /> : null}
          </View>
          <Text variant="caption" tone="secondary">
            {`${displayDate(current.start)} – ${displayDate(current.end)}, including charges due later this month`}
          </Text>
          <Text variant="caption" tone="secondary">
            {change !== null
              ? `vs ${money(previousTotal)} in ${previousLabel}`
              : `No charges in ${previousLabel} to compare with`}
          </Text>
          <View style={styles.chart}>
            <BarChart data={toBars(insights.chart)} height={120} />
          </View>
        </Card>

        <View>
          <SectionHeader title="Spend by category" />
          <Card style={styles.categories}>
            {categories.length > 0 ? (
              categories.map((entry) => (
                <View key={entry.category} style={styles.gap}>
                  <View style={styles.categoryRow}>
                    <Text variant="bodySmall" style={styles.categoryName}>
                      {CATEGORY_LABELS[entry.category]}
                    </Text>
                    <Text variant="bodySmall" tabular>
                      {money(entry.amount)}
                    </Text>
                    <Text variant="bodySmall" tone="secondary" tabular style={styles.percent}>
                      {`${Math.round(entry.share * 100)}%`}
                    </Text>
                  </View>
                  <ProgressBar value={entry.share} />
                </View>
              ))
            ) : (
              <Text variant="bodySmall" tone="secondary" style={styles.center}>
                No charges in this period.
              </Text>
            )}
          </Card>
        </View>

        <View>
          <SectionHeader title="Monthly trend" />
          <Card>
            <BarChart data={toBars(insights.trend)} height={64} showLabels={false} />
          </Card>
        </View>
      </>
    );
  }

  return (
    <Screen>
      <ScreenHeader title="Insights" />
      {renderContent()}
    </Screen>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    chips: {
      gap: theme.spacing.sm,
    },
    gap: {
      gap: theme.spacing.xs,
    },
    amountRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
    },
    chart: {
      marginTop: theme.spacing.lg,
    },
    categories: {
      gap: theme.spacing.lg,
    },
    categoryRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
    },
    categoryName: {
      flex: 1,
    },
    percent: {
      minWidth: theme.spacing['3xl'],
      textAlign: 'right',
    },
    center: {
      textAlign: 'center',
    },
  });
