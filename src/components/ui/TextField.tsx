import { useState } from 'react';
import { StyleSheet, TextInput, type TextInputProps, View } from 'react-native';

import { type Theme, useTheme, useThemedStyles } from '@/theme';

import { Icon, type IconName } from './Icon';
import { Text } from './Text';

type TextFieldProps = Omit<TextInputProps, 'style' | 'placeholderTextColor'> & {
  label?: string;
  icon?: IconName;
  /** Validation message; also switches the border to the danger colour. */
  error?: string | undefined;
};

/** 48 px input with label, focus and validation states (DESIGN_SPEC.md §6). */
export function TextField({ label, icon, error, onFocus, onBlur, ...inputProps }: TextFieldProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const [focused, setFocused] = useState(false);

  return (
    <View style={styles.container}>
      {label ? (
        <Text variant="caption" tone="secondary">
          {label}
        </Text>
      ) : null}
      <View style={[styles.field, focused && styles.focused, error ? styles.invalid : null]}>
        {icon ? <Icon name={icon} size="md" color={theme.colors.textSecondary} /> : null}
        <TextInput
          {...inputProps}
          accessibilityLabel={inputProps.accessibilityLabel ?? label}
          placeholderTextColor={theme.colors.textSecondary}
          selectionColor={theme.colors.primary}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          style={styles.input}
        />
      </View>
      {error ? (
        <Text variant="caption" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      gap: theme.spacing.xs,
    },
    field: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
      minHeight: 48,
      paddingHorizontal: theme.spacing.md,
      borderRadius: theme.radius.input,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
    },
    focused: {
      borderColor: theme.colors.primary,
    },
    invalid: {
      borderColor: theme.colors.danger,
    },
    input: {
      ...theme.typography.body,
      flex: 1,
      color: theme.colors.textPrimary,
      paddingVertical: theme.spacing.md,
    },
  });
