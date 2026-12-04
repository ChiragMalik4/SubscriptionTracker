import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { type Theme, useThemedStyles } from '@/theme';

import { Text } from './Text';

type ScreenHeaderProps = {
  title: string;
  /** Right-aligned actions (icon buttons, selectors). */
  actions?: ReactNode;
};

export function ScreenHeader({ title, actions }: ScreenHeaderProps) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.row}>
      <Text variant="h1" accessibilityRole="header" style={styles.title} numberOfLines={1}>
        {title}
      </Text>
      {actions ? <View style={styles.actions}>{actions}</View> : null}
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.md,
      minHeight: 44,
    },
    title: {
      flex: 1,
    },
    actions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
    },
  });
