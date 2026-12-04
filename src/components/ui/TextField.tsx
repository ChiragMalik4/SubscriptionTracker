import { useState } from 'react';
import { StyleSheet, TextInput, type TextInputProps, View } from 'react-native';

import { type Theme, useTheme, useThemedStyles } from '@/theme';

import { Icon, type IconName } from './Icon';
import { Text } from './Text';

type TextFieldProps = Omit<TextInputProps, 'style' | 'placeholderTextColor'> & {
  label?: string;
  icon?: IconName;
  /** Fixed text before the input, e.g. "₹". */
  prefix?: string;
  /** Supporting text under the field (hidden while an error is shown). */
  hint?: string | undefined;
  /** Validation message; also switches the border to the danger colour. */
  error?: string | undefined;
};

/** 48 px input with label, focus and validation states (DESIGN_SPEC.md §6). */
export function TextField({
  label,
  icon,
  prefix,
  hint,
  error,
  onFocus,
  onBlur,
  multiline,
  ...inputProps
}: TextFieldProps) {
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
      <View
        style={[
          styles.field,
          multiline && styles.multilineField,
          focused && styles.focused,
          error ? styles.invalid : null,
        ]}
      >
        {icon ? <Icon name={icon} size="md" color={theme.colors.textSecondary} /> : null}
        {prefix ? (
          <Text variant="body" tone="secondary" importantForAccessibility="no">
            {prefix}
          </Text>
        ) : null}
        <TextInput
          {...inputProps}
          multiline={multiline}
          accessibilityLabel={inputProps.accessibilityLabel ?? label}
          accessibilityHint={error ?? hint}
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
          style={[styles.input, multiline && styles.multilineInput]}
        />
      </View>
      {error ? (
        <Text variant="caption" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : hint ? (
        <Text variant="caption" tone="secondary">
          {hint}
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
    multilineField: {
      alignItems: 'flex-start',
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
    multilineInput: {
      minHeight: 96,
      textAlignVertical: 'top',
    },
  });
