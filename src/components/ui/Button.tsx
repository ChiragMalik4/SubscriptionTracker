import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { type Theme, useTheme, useThemedStyles } from '@/theme';

import { Icon, type IconName } from './Icon';
import { Text } from './Text';

type ButtonProps = {
  label: string;
  onPress: () => void;
  /** `danger` is a secondary button with danger-coloured content (destructive actions). */
  variant?: 'primary' | 'secondary' | 'danger';
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  /** Stretch to the container width. */
  fullWidth?: boolean;
};

/** 48 px button with pressed, disabled and loading states (DESIGN_SPEC.md §6). */
export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  disabled = false,
  loading = false,
  fullWidth = false,
}: ButtonProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const isPrimary = variant === 'primary';
  const contentColor = isPrimary
    ? theme.colors.onPrimary
    : variant === 'danger'
      ? theme.colors.danger
      : theme.colors.textPrimary;
  const inactive = disabled || loading;

  return (
    <Pressable
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy: loading }}
      style={({ pressed }) => [
        styles.base,
        isPrimary ? styles.primary : styles.secondary,
        fullWidth && styles.fullWidth,
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={contentColor} />
      ) : (
        <View style={styles.content}>
          {icon ? <Icon name={icon} size="md" color={contentColor} /> : null}
          <Text variant="bodySmall" style={[styles.label, { color: contentColor }]}>
            {label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    base: {
      minHeight: 48,
      paddingHorizontal: theme.spacing.xl,
      borderRadius: theme.radius.button,
      alignItems: 'center',
      justifyContent: 'center',
      alignSelf: 'flex-start',
    },
    primary: {
      backgroundColor: theme.colors.primary,
    },
    secondary: {
      backgroundColor: theme.colors.surface,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    fullWidth: {
      alignSelf: 'stretch',
    },
    pressed: {
      opacity: 0.85,
    },
    disabled: {
      opacity: 0.45,
    },
    content: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
    },
    label: {
      ...theme.typography.h3,
      fontSize: theme.typography.bodySmall.fontSize,
    },
  });
