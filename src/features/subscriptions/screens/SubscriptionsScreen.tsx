import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import {
  Card,
  Chip,
  ChoiceChips,
  EmptyState,
  IconButton,
  LoadingState,
  Screen,
  ScreenHeader,
  Text,
  TextField,
} from '@/components/ui';
import { useToday } from '@/lib/hooks/useToday';
import { useConversion } from '@/store/useExchangeRateStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { type Theme, useThemedStyles } from '@/theme';

import { SubscriptionListItem } from '../components/SubscriptionListItem';
import {
  buildSubscriptionList,
  DEFAULT_LIST_QUERY,
  hasPanelSettings,
  LIST_SORT_CHOICES,
  type ListQuery,
  noResultsMessage,
  panelSummary,
  STATUS_FILTERS,
} from '../subscriptionList';

export function SubscriptionsScreen() {
  const router = useRouter();
  const styles = useThemedStyles(createStyles);
  const today = useToday();
  const [query, setQuery] = useState<ListQuery>(DEFAULT_LIST_QUERY);
  const [searchOpen, setSearchOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const subscriptions = useSubscriptionStore((s) => s.subscriptions);
  const payments = useSubscriptionStore((s) => s.payments);
  const status = useSubscriptionStore((s) => s.status);
  const error = useSubscriptionStore((s) => s.error);
  const loadIssues = useSubscriptionStore((s) => s.loadIssues);
  const hydrate = useSubscriptionStore((s) => s.hydrate);

  const { conversion } = useConversion();

  const view = useMemo(
    () => buildSubscriptionList(subscriptions, payments, query, conversion),
    [subscriptions, payments, query, conversion],
  );

  // Search and the filter panel only apply once there is a list to narrow.
  const canFilter = status === 'ready' && subscriptions.length > 0;
  const addSubscription = () => router.push('/subscription/new');
  const update = (changes: Partial<ListQuery>) => setQuery((q) => ({ ...q, ...changes }));
  const closeSearch = () => {
    setSearchOpen(false);
    update({ search: '' });
  };
  // Sorting never hides anything, so clearing filters keeps the chosen sort.
  const clearFilters = () => {
    setSearchOpen(false);
    setQuery((q) => ({ ...DEFAULT_LIST_QUERY, sort: q.sort }));
  };
  const resetPanel = () =>
    update({ category: DEFAULT_LIST_QUERY.category, sort: DEFAULT_LIST_QUERY.sort });

  function renderContent() {
    if (status === 'idle' || status === 'loading') {
      return <LoadingState label="Loading subscriptions…" />;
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
    if (subscriptions.length === 0) {
      return (
        <EmptyState
          icon="calendar-outline"
          title="No subscriptions yet"
          message="Add your first subscription to track what you pay and when it renews."
          action={{ label: 'Add subscription', onPress: addSubscription }}
        />
      );
    }
    return (
      <>
        {searchOpen ? (
          <View style={styles.searchRow}>
            <View style={styles.searchField}>
              <TextField
                icon="search-outline"
                placeholder="Search by name"
                accessibilityLabel="Search by name"
                value={query.search}
                onChangeText={(search) => update({ search })}
                autoFocus
                autoCorrect={false}
                autoCapitalize="none"
                returnKeyType="search"
              />
            </View>
            <IconButton icon="close" accessibilityLabel="Close search" onPress={closeSearch} />
          </View>
        ) : null}

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chips}
        >
          {STATUS_FILTERS.map(({ value, label }) => (
            <Chip
              key={value}
              label={label}
              count={view.statusCounts[value]}
              selected={query.status === value}
              onPress={() => update({ status: value })}
            />
          ))}
        </ScrollView>

        {filtersOpen ? (
          <Card style={styles.panel}>
            <ChoiceChips
              label="Category"
              options={view.categoryOptions}
              value={query.category}
              onChange={(category) => update({ category })}
            />
            <ChoiceChips
              label="Sort by"
              options={LIST_SORT_CHOICES}
              value={query.sort}
              onChange={(sort) => update({ sort })}
            />
          </Card>
        ) : hasPanelSettings(query) ? (
          <View style={styles.summary}>
            <Text variant="bodySmall" tone="secondary" style={styles.summaryText}>
              {panelSummary(query)}
            </Text>
            <Chip label="Reset" onPress={resetPanel} />
          </View>
        ) : null}

        {view.rows.length > 0 ? (
          <Card padding="none">
            {view.rows.map(({ subscription, nextDue }, index) => (
              <SubscriptionListItem
                key={subscription.id}
                subscription={subscription}
                nextDue={nextDue}
                today={today}
                divider={index > 0}
                onPress={() =>
                  router.push({ pathname: '/subscription/[id]', params: { id: subscription.id } })
                }
              />
            ))}
          </Card>
        ) : (
          <EmptyState
            icon="search-outline"
            title="No matching subscriptions"
            message={noResultsMessage(query)}
            action={{ label: 'Clear filters', onPress: clearFilters }}
          />
        )}
      </>
    );
  }

  return (
    <Screen>
      <ScreenHeader
        title="Subscriptions"
        actions={
          <>
            <IconButton
              icon="search-outline"
              accessibilityLabel="Search subscriptions"
              onPress={() => (searchOpen ? closeSearch() : setSearchOpen(true))}
              disabled={!canFilter}
            />
            <IconButton
              icon="options-outline"
              accessibilityLabel={filtersOpen ? 'Hide filter and sort' : 'Filter and sort'}
              onPress={() => setFiltersOpen((open) => !open)}
              disabled={!canFilter}
            />
            <IconButton
              icon="add"
              variant="primary"
              accessibilityLabel="Add subscription"
              onPress={addSubscription}
            />
          </>
        }
      />

      {loadIssues.length > 0 ? (
        <Card>
          <Text variant="bodySmall" tone="secondary">
            Some saved data couldn&apos;t be read. A backup copy was kept, and everything readable
            is shown below.
          </Text>
        </Card>
      ) : null}

      {renderContent()}
    </Screen>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    chips: {
      gap: theme.spacing.sm,
    },
    searchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
    },
    searchField: {
      flex: 1,
    },
    panel: {
      gap: theme.spacing.lg,
    },
    summary: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
    },
    summaryText: {
      flex: 1,
    },
  });
