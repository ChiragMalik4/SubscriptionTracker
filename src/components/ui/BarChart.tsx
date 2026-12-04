import { StyleSheet, View } from 'react-native';

import { type Theme, useThemedStyles } from '@/theme';

import { Text } from './Text';

export type BarDatum = { label: string; value: number };

type BarChartProps = {
  data: readonly BarDatum[];
  /** Index drawn in the primary colour (others use primary-light). Defaults to the last bar. */
  highlightIndex?: number;
  height?: number;
  showLabels?: boolean;
};

/**
 * Minimal View-based bar chart (no chart library). Bars scale to the largest value; an all-zero
 * series draws minimum-height bars. Labels may repeat (e.g. narrow month initials).
 */
export function BarChart({ data, highlightIndex, height = 96, showLabels = true }: BarChartProps) {
  const styles = useThemedStyles(createStyles);
  const max = Math.max(...data.map((d) => d.value), 1);
  const highlighted = highlightIndex ?? data.length - 1;

  return (
    <View style={styles.row} accessibilityRole="image">
      {data.map((datum, index) => {
        const isHighlighted = index === highlighted;
        return (
          <View key={index} style={styles.column}>
            <View style={[styles.track, { height }]}>
              <View
                style={[
                  styles.bar,
                  isHighlighted && styles.barHighlighted,
                  { height: `${(datum.value / max) * 100}%` },
                ]}
              />
            </View>
            {showLabels ? (
              <Text
                variant="caption"
                tone={isHighlighted ? 'primary' : 'secondary'}
                numberOfLines={1}
              >
                {datum.label}
              </Text>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      gap: theme.spacing.md,
    },
    column: {
      flex: 1,
      alignItems: 'center',
      gap: theme.spacing.sm,
    },
    track: {
      width: '100%',
      justifyContent: 'flex-end',
    },
    bar: {
      width: '100%',
      minHeight: 4,
      borderRadius: theme.spacing.sm,
      backgroundColor: theme.colors.primaryLight,
    },
    barHighlighted: {
      backgroundColor: theme.colors.primary,
    },
  });
