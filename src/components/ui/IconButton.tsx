import { Pressable, StyleSheet } from 'react-native';

import { type Theme, useTheme, useThemedStyles } from '@/theme';

import { Icon, type IconName } from './Icon';

type IconButtonProps = {
  icon: IconName;
  accessibilityLabel: string;
  onPress?: () => void;
  variant?: 'primary' | 'secondary';
  disabled?: boolean;
};

/** Square 40 px icon action, e.g. search / add in a screen header. */
export function IconButton({
  icon,
  accessibilityLabel,
  onPress,
  variant = 'secondary',
  disabled = false,
}: IconButtonProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const isPrimary = variant === 'primary';
  const inactive = disabled || !onPress;

  return (
    <Pressable
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: inactive }}
      hitSlop={4}
      style={({ pressed }) => [
        styles.base,
        isPrimary ? styles.primary : styles.secondary,
        pressed && styles.pressed,
        inactive && styles.disabled,
      ]}
    >
      <Icon
        name={icon}
        size="md"
        color={isPrimary ? theme.colors.onPrimary : theme.colors.textPrimary}
      />
    </Pressable>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    base: {
      width: 40,
      height: 40,
      borderRadius: theme.radius.button,
      alignItems: 'center',
      justifyContent: 'center',
    },
    primary: {
      backgroundColor: theme.colors.primary,
    },
    secondary: {
      backgroundColor: theme.colors.surface,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    pressed: {
      opacity: 0.85,
    },
    disabled: {
      opacity: 0.45,
    },
  });
