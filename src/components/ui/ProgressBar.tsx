import { StyleSheet, View } from 'react-native';

import { type Theme, useThemedStyles } from '@/theme';

type ProgressBarProps = {
  /** 0–1; values outside the range are clamped. */
  value: number;
};

export function ProgressBar({ value }: ProgressBarProps) {
  const styles = useThemedStyles(createStyles);
  const percent = Math.min(Math.max(value, 0), 1) * 100;
  return (
    <View style={styles.track}>
      <View style={[styles.fill, { width: `${percent}%` }]} />
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    track: {
      height: 6,
      borderRadius: theme.radius.pill,
      backgroundColor: theme.colors.primaryLight,
      overflow: 'hidden',
    },
    fill: {
      height: '100%',
      borderRadius: theme.radius.pill,
      backgroundColor: theme.colors.primary,
    },
  });
