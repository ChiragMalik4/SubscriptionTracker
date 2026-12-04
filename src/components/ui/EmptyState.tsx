import { StyleSheet, View } from 'react-native';

import { type Theme, useTheme, useThemedStyles } from '@/theme';

import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

type EmptyStateProps = {
  icon: IconName;
  title: string;
  message?: string;
  action?: { label: string; onPress: () => void };
  tone?: 'neutral' | 'danger';
};

/** Centered message for empty lists, errors and missing items. */
export function EmptyState({ icon, title, message, action, tone = 'neutral' }: EmptyStateProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const accent = tone === 'danger' ? theme.colors.danger : theme.colors.primary;

  return (
    <View style={styles.container}>
      <View style={[styles.iconTile, tone === 'danger' && styles.iconTileDanger]}>
        <Icon name={icon} size="lg" color={accent} />
      </View>
      <Text variant="h3" style={styles.center} accessibilityRole="header">
        {title}
      </Text>
      {message ? (
        <Text variant="bodySmall" tone="secondary" style={styles.center}>
          {message}
        </Text>
      ) : null}
      {action ? (
        <View style={styles.action}>
          <Button label={action.label} onPress={action.onPress} />
        </View>
      ) : null}
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      alignItems: 'center',
      gap: theme.spacing.sm,
      paddingVertical: theme.spacing['3xl'],
      paddingHorizontal: theme.spacing.xl,
    },
    iconTile: {
      width: 56,
      height: 56,
      borderRadius: theme.radius.card,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.primaryLight,
      marginBottom: theme.spacing.sm,
    },
    iconTileDanger: {
      backgroundColor: theme.colors.surface,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    center: {
      textAlign: 'center',
    },
    action: {
      marginTop: theme.spacing.md,
    },
  });
