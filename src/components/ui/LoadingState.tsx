import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { type Theme, useTheme, useThemedStyles } from '@/theme';

import { Text } from './Text';

export function LoadingState({ label = 'Loading…' }: { label?: string }) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.container} accessibilityRole="progressbar" accessibilityLabel={label}>
      <ActivityIndicator color={theme.colors.primary} />
      <Text variant="bodySmall" tone="secondary">
        {label}
      </Text>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      alignItems: 'center',
      gap: theme.spacing.sm,
      paddingVertical: theme.spacing['3xl'],
    },
  });
