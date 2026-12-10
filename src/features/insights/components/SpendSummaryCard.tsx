import { StyleSheet, View } from 'react-native';

import { BarChart, Card, ChangeBadge, Text } from '@/components/ui';
import { type ConvertedTotal } from '@/domain/money/exchange';
import { type MonthlyCharges } from '@/domain/subscription/spending';
import {
  displayDate,
  displayPeriod,
  excludedNote,
  monthLabel,
  ratesNote,
  totalText,
} from '@/lib/format';
import { useConversion } from '@/store/useExchangeRateStore';
import { useCurrency } from '@/store/useSettingsStore';
import { type Theme, useThemedStyles } from '@/theme';

import { type Expected, type Period } from '../insights';

/** Month bars; more than six bars use initials so labels fit narrow screens. */
export const toBars = (series: readonly MonthlyCharges[]) =>
  series.map((m) => ({
    label: monthLabel(m.month, series.length > 6 ? 'narrow' : 'short'),
    value: m.amount,
  }));

type SpendSummaryCardProps = {
  current: Period;
  previous: Period;
  total: ConvertedTotal;
  previousTotal: ConvertedTotal;
  change: number | null;
  /** What the change is measured against, for screen readers ("the previous month"). */
  comparedWith: string;
  /** Still expected by the end of the current month; null when not shown (past months). */
  expected: Expected | null;
  /** Monthly paid totals; the last bar is highlighted. Omitted: no chart (the Month view). */
  chart?: readonly MonthlyCharges[];
};

/** "Total paid" for a period: successful payments only, compared with the previous period. */
export function SpendSummaryCard({
  current,
  previous,
  total,
  previousTotal,
  change,
  comparedWith,
  expected,
  chart,
}: SpendSummaryCardProps) {
  const currency = useCurrency();
  const styles = useThemedStyles(createStyles);
  const { view: rates, foreign } = useConversion();

  const previousSpan = displayPeriod(previous.start, previous.end);
  const totalExcluded = excludedNote(total);
  const expectedExcluded = expected ? excludedNote(expected) : null;
  let comparison: string;
  if (change !== null) {
    comparison = `vs ${totalText(previousTotal, currency)} paid ${previousSpan}`;
  } else if (total.complete && previousTotal.complete) {
    comparison = `No payments ${previousSpan} to compare with`;
  } else {
    // A change against a partial total would mislead.
    comparison = `${totalText(previousTotal, currency)} paid ${previousSpan}; not compared while some amounts can’t be converted`;
  }

  return (
    <Card style={styles.gap}>
      <Text variant="bodySmall" tone="secondary">
        Total paid
      </Text>
      <View style={styles.amountRow}>
        <Text variant="display" tabular numberOfLines={1} adjustsFontSizeToFit>
          {totalText(total, currency)}
        </Text>
        {change !== null ? <ChangeBadge change={change} comparedWith={comparedWith} /> : null}
      </View>
      <Text variant="caption" tone="secondary">
        {`Successful payments, ${displayPeriod(current.start, current.end)}`}
      </Text>
      {totalExcluded ? (
        <Text variant="caption" tone="secondary">
          {totalExcluded}
        </Text>
      ) : null}
      <Text variant="caption" tone="secondary">
        {comparison}
      </Text>
      {expected && expected.count > 0 ? (
        <Text variant="caption" tone="secondary">
          {`${totalText(expected, currency)} still expected by ${displayDate(expected.by)}` +
            (expected.overdueCount > 0 ? ` · ${expected.overdueCount} overdue` : '') +
            (expectedExcluded ? ` · ${expectedExcluded}` : '')}
        </Text>
      ) : null}
      {chart ? (
        <View style={styles.chart}>
          <BarChart data={toBars(chart)} height={120} />
        </View>
      ) : null}
      {foreign.length > 0 ? (
        <Text variant="caption" tone="secondary">
          {ratesNote(rates)}
        </Text>
      ) : null}
    </Card>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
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
  });
