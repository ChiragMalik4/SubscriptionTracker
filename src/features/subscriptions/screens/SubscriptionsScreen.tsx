import { useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import {
  Avatar,
  Card,
  Chip,
  IconButton,
  ListItem,
  Screen,
  ScreenHeader,
  Text,
} from '@/components/ui';
import { APP_CONFIG } from '@/config/app.config';
import { formatMoney } from '@/domain/money/money';
import { type Theme, useThemedStyles } from '@/theme';

import { subscriptionsSample } from '../sampleData';

type Filter = 'all' | 'active' | 'cancelled';

const FILTERS: readonly { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'active', label: 'Active' },
  { key: 'cancelled', label: 'Cancelled' },
];

export function SubscriptionsScreen() {
  const styles = useThemedStyles(createStyles);
  const [filter, setFilter] = useState<Filter>('all');

  const countFor = (key: Filter) =>
    key === 'all'
      ? subscriptionsSample.length
      : subscriptionsSample.filter((s) => s.status === key).length;
  const visible =
    filter === 'all' ? subscriptionsSample : subscriptionsSample.filter((s) => s.status === filter);

  return (
    <Screen>
      {/* Search and add are wired up in Phases 5 and 3. */}
      <ScreenHeader
        title="Subscriptions"
        actions={
          <>
            <IconButton icon="search-outline" accessibilityLabel="Search subscriptions" />
            <IconButton icon="add" variant="primary" accessibilityLabel="Add subscription" />
          </>
        }
      />

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chips}
      >
        {FILTERS.map(({ key, label }) => (
          <Chip
            key={key}
            label={label}
            count={countFor(key)}
            selected={filter === key}
            onPress={() => setFilter(key)}
          />
        ))}
      </ScrollView>

      {visible.length > 0 ? (
        <Card padding="none">
          {visible.map((item, index) => (
            <ListItem
              key={item.id}
              divider={index > 0}
              leading={<Avatar name={item.name} />}
              title={item.name}
              subtitle={`${formatMoney(item.amount, APP_CONFIG.currency, APP_CONFIG.locale)} / ${item.period}`}
              caption={`Next: ${item.nextRenewal}`}
            />
          ))}
        </Card>
      ) : (
        <Card>
          <Text variant="bodySmall" tone="secondary" style={styles.empty}>
            No subscriptions here yet.
          </Text>
        </Card>
      )}
    </Screen>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    chips: {
      gap: theme.spacing.sm,
    },
    empty: {
      textAlign: 'center',
    },
  });
