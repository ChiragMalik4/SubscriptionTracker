import { useEffect, useRef } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, View } from 'react-native';

import { IconButton, Text } from '@/components/ui';
import { type IsoDate } from '@/domain/date/isoDate';
import { monthTitle } from '@/lib/format';
import { type Theme, useThemedStyles } from '@/theme';

type MonthNavigatorProps = {
  month: IsoDate;
  isCurrent: boolean;
  previousMonth: IsoDate;
  nextMonth: IsoDate;
  canGoPrevious: boolean;
  canGoNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
};

/**
 * ‹ March 2026 › — steps through months; the next button is disabled on the current month and
 * the previous one at the earliest month with payments. A month change is announced to screen
 * readers: Android through the title's live region, iOS (no live regions) explicitly — once per
 * change, never on mount.
 */
export function MonthNavigator({
  month,
  isCurrent,
  previousMonth,
  nextMonth,
  canGoPrevious,
  canGoNext,
  onPrevious,
  onNext,
}: MonthNavigatorProps) {
  const styles = useThemedStyles(createStyles);
  const title = monthTitle(month);

  const announced = useRef(month);
  useEffect(() => {
    if (announced.current === month) return;
    announced.current = month;
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(title);
  }, [month, title]);

  return (
    <View style={styles.row}>
      <IconButton
        icon="chevron-back"
        accessibilityLabel={
          canGoPrevious ? `Previous month, ${monthTitle(previousMonth)}` : 'No earlier payments'
        }
        disabled={!canGoPrevious}
        onPress={onPrevious}
      />
      <View style={styles.title}>
        {/* Announced when the month changes. */}
        <Text variant="h3" accessibilityRole="header" accessibilityLiveRegion="polite">
          {title}
        </Text>
        {isCurrent ? (
          <Text variant="caption" tone="secondary">
            This month
          </Text>
        ) : null}
      </View>
      <IconButton
        icon="chevron-forward"
        accessibilityLabel={`Next month, ${monthTitle(nextMonth)}`}
        disabled={!canGoNext}
        onPress={onNext}
      />
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
    },
    title: {
      flex: 1,
      alignItems: 'center',
    },
  });
