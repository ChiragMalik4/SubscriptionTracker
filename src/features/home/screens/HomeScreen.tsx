import { StyleSheet, View } from 'react-native';

import {
  Avatar,
  Badge,
  BarChart,
  Card,
  ListItem,
  Screen,
  SectionHeader,
  Text,
} from '@/components/ui';
import { APP_CONFIG } from '@/config/app.config';
import { formatMoney, type MinorUnits } from '@/domain/money/money';
import { type Theme, useThemedStyles } from '@/theme';

import { StatCard } from '../components/StatCard';
import { getGreeting } from '../greeting';
import { homeSample } from '../sampleData';

const money = (amount: MinorUnits) => formatMoney(amount, APP_CONFIG.currency, APP_CONFIG.locale);

export function HomeScreen() {
  const styles = useThemedStyles(createStyles);
  const greeting = getGreeting(new Date().getHours());

  return (
    <Screen>
      <Text variant="h1" accessibilityRole="header">
        {greeting}
      </Text>

      <Card style={styles.summary}>
        <Text variant="bodySmall" tone="secondary">
          Your monthly spend
        </Text>
        <View style={styles.amountRow}>
          <Text variant="display" tabular numberOfLines={1} adjustsFontSizeToFit>
            {money(homeSample.monthlySpend)}
          </Text>
          <Badge tone="success" icon="arrow-down" label={`${homeSample.changePercent}%`} />
        </View>
        <Text variant="caption" tone="secondary">
          vs last month ({money(homeSample.previousMonthSpend)})
        </Text>
        <View style={styles.chart}>
          <BarChart data={homeSample.trend} height={72} showLabels={false} />
        </View>
      </Card>

      <View style={styles.stats}>
        <StatCard
          icon="calendar-outline"
          label="Active subscriptions"
          value={String(homeSample.activeCount)}
        />
        <StatCard
          icon="wallet-outline"
          label="Monthly spend"
          value={money(homeSample.monthlySpend)}
        />
      </View>

      <View>
        <SectionHeader title="Upcoming renewals" actionLabel="See all" />
        <Card padding="none">
          {homeSample.upcoming.map((item, index) => (
            <ListItem
              key={item.id}
              divider={index > 0}
              leading={<Avatar name={item.name} />}
              title={item.name}
              caption={`Renews in ${item.daysUntil} days`}
              trailing={
                <Text variant="h3" tabular>
                  {money(item.amount)}
                </Text>
              }
            />
          ))}
        </Card>
      </View>
    </Screen>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    summary: {
      gap: theme.spacing.xs,
    },
    amountRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
    },
    chart: {
      marginTop: theme.spacing.md,
    },
    stats: {
      flexDirection: 'row',
      gap: theme.spacing.md,
    },
  });
