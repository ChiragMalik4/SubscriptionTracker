import { StyleSheet, View } from 'react-native';

import {
  Badge,
  BarChart,
  Card,
  Chip,
  ProgressBar,
  Screen,
  ScreenHeader,
  SectionHeader,
  Text,
} from '@/components/ui';
import { APP_CONFIG } from '@/config/app.config';
import { formatMoney } from '@/domain/money/money';
import { type Theme, useThemedStyles } from '@/theme';

import { insightsSample } from '../sampleData';

export function InsightsScreen() {
  const styles = useThemedStyles(createStyles);

  return (
    <Screen>
      {/* Date-range selection is implemented with real insights in Phase 4. */}
      <ScreenHeader title="Insights" actions={<Chip label="This month" selected />} />

      <Card style={styles.gap}>
        <Text variant="bodySmall" tone="secondary">
          Total spend
        </Text>
        <View style={styles.amountRow}>
          <Text variant="display" tabular numberOfLines={1} adjustsFontSizeToFit>
            {formatMoney(insightsSample.totalSpend, APP_CONFIG.currency, APP_CONFIG.locale)}
          </Text>
          <Badge tone="success" icon="arrow-down" label={`${insightsSample.changePercent}%`} />
        </View>
        <View style={styles.chart}>
          <BarChart data={insightsSample.monthly} height={120} />
        </View>
      </Card>

      <View>
        <SectionHeader title="Spend by category" />
        <Card style={styles.categories}>
          {insightsSample.categories.map((category) => (
            <View key={category.name} style={styles.gap}>
              <View style={styles.categoryRow}>
                <Text variant="bodySmall" style={styles.categoryName}>
                  {category.name}
                </Text>
                <Text variant="bodySmall" tone="secondary" tabular>
                  {Math.round(category.share * 100)}%
                </Text>
              </View>
              <ProgressBar value={category.share} />
            </View>
          ))}
        </Card>
      </View>

      <View>
        <SectionHeader title="Monthly trend" />
        <Card>
          <BarChart data={insightsSample.monthly} height={64} showLabels={false} />
        </Card>
      </View>
    </Screen>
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
    categories: {
      gap: theme.spacing.lg,
    },
    categoryRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    categoryName: {
      flex: 1,
    },
  });
