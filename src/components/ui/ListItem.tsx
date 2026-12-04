import { type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { type Theme, useTheme, useThemedStyles } from '@/theme';

import { Icon } from './Icon';
import { Text } from './Text';

type ListItemProps = {
  title: string;
  subtitle?: string;
  /** Extra supporting line, e.g. "Next: Apr 7, 2026". */
  caption?: string;
  leading?: ReactNode;
  /** Right-aligned content, e.g. an amount. */
  trailing?: ReactNode;
  /** Draw a separator above this row (for rows after the first in a group). */
  divider?: boolean;
  /** When provided the row is pressable and shows a chevron. */
  onPress?: () => void;
};

export function ListItem({
  title,
  subtitle,
  caption,
  leading,
  trailing,
  divider = false,
  onPress,
}: ListItemProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  const content = (
    <>
      {leading}
      <View style={styles.text}>
        <Text variant="h3" numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="bodySmall" tone="secondary" numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
        {caption ? (
          <Text variant="caption" tone="secondary" numberOfLines={1}>
            {caption}
          </Text>
        ) : null}
      </View>
      {trailing}
      {onPress ? (
        <Icon name="chevron-forward" size="md" color={theme.colors.textSecondary} />
      ) : null}
    </>
  );

  return (
    <View style={divider && styles.divider}>
      {onPress ? (
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        >
          {content}
        </Pressable>
      ) : (
        <View style={styles.row}>{content}</View>
      )}
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.md,
      minHeight: 56,
      paddingVertical: theme.spacing.md,
      paddingHorizontal: theme.spacing.lg,
    },
    pressed: {
      backgroundColor: theme.colors.primaryLight,
    },
    divider: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.colors.border,
    },
    text: {
      flex: 1,
      gap: 2,
    },
  });
