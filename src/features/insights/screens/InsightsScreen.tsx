import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { Chip, EmptyState, LoadingState, Screen, ScreenHeader } from '@/components/ui';
import { type IsoDate } from '@/domain/date/isoDate';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { type Theme, useThemedStyles } from '@/theme';

import { MonthInsights } from '../components/MonthInsights';
import { RangeInsights } from '../components/RangeInsights';
import { INSIGHTS_RANGES, type InsightsRange } from '../insights';

/**
 * Insights: the Month range browses payment history month by month (current month by default);
 * 3 and 12 months show period-to-date totals. The chosen month is kept while switching ranges.
 */
export function InsightsScreen() {
  const router = useRouter();
  const styles = useThemedStyles(createStyles);
  const [range, setRange] = useState<InsightsRange>('month');
  // null follows the current month (rolls over at midnight); a chosen month stays chosen.
  const [selectedMonth, setSelectedMonth] = useState<IsoDate | null>(null);

  const status = useSubscriptionStore((s) => s.status);
  const error = useSubscriptionStore((s) => s.error);
  const hydrate = useSubscriptionStore((s) => s.hydrate);
  const hasSubscriptions = useSubscriptionStore((s) => s.subscriptions.length > 0);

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
        {range === 'month' ? (
          <MonthInsights selected={selectedMonth} onSelect={setSelectedMonth} />
        ) : (
          <RangeInsights range={range} />
        )}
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
  });
