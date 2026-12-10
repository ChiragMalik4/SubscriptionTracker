import { StyleSheet, View } from 'react-native';

import { Card, ProgressBar, SectionHeader, Text } from '@/components/ui';
import { type CategorySpend } from '@/domain/subscription/spending';
import { CATEGORY_LABELS } from '@/domain/subscription/subscription';
import { excludedNote, totalText } from '@/lib/format';
import { useCurrency } from '@/store/useSettingsStore';
import { type Theme, useThemedStyles } from '@/theme';

/** "Spend by category": paid amounts by the category saved with each payment. */
export function CategoryBreakdown({ categories }: { categories: readonly CategorySpend[] }) {
  const currency = useCurrency();
  const styles = useThemedStyles(createStyles);
  const shares = categories.every((entry) => entry.share !== null);

  return (
    <View>
      <SectionHeader title="Spend by category" />
      <Card style={styles.categories}>
        {categories.length > 0 ? (
          categories.map((entry) => {
            const excluded = excludedNote(entry);
            return (
              <View key={entry.category} style={styles.gap}>
                <View style={styles.categoryRow}>
                  <Text variant="bodySmall" style={styles.categoryName}>
                    {CATEGORY_LABELS[entry.category]}
                  </Text>
                  <Text variant="bodySmall" tabular>
                    {totalText(entry, currency)}
                  </Text>
                  {/* Shares of a partial total would mislead: hidden until all convert. */}
                  {shares && entry.share !== null ? (
                    <Text variant="bodySmall" tone="secondary" tabular style={styles.percent}>
                      {`${Math.round(entry.share * 100)}%`}
                    </Text>
                  ) : null}
                </View>
                {excluded ? (
                  <Text variant="caption" tone="secondary">
                    {excluded}
                  </Text>
                ) : null}
                {shares && entry.share !== null ? <ProgressBar value={entry.share} /> : null}
              </View>
            );
          })
        ) : (
          <Text variant="bodySmall" tone="secondary" style={styles.center}>
            No payments in this period.
          </Text>
        )}
      </Card>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    gap: {
      gap: theme.spacing.xs,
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
