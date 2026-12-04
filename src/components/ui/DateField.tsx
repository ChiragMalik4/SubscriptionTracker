import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { type Theme, useTheme, useThemedStyles } from '@/theme';

import { Icon } from './Icon';
import { Text } from './Text';

type DateFieldProps = {
  label: string;
  /** Selected date (local midnight). */
  value: Date;
  /** Formatted value shown in the field, e.g. "7 Apr 2026". */
  displayValue: string;
  onChange: (date: Date) => void;
  hint?: string | undefined;
  error?: string | undefined;
};

/**
 * Date input styled like `TextField`. Android opens the native date dialog; iOS expands an
 * inline calendar under the field.
 */
export function DateField({ label, value, displayValue, onChange, hint, error }: DateFieldProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const [iosPickerOpen, setIosPickerOpen] = useState(false);

  const open = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value,
        mode: 'date',
        onValueChange: (_event, date) => onChange(date),
      });
    } else {
      setIosPickerOpen((isOpen) => !isOpen);
    }
  };

  return (
    <View style={styles.container}>
      <Text variant="caption" tone="secondary">
        {label}
      </Text>
      <Pressable
        onPress={open}
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${displayValue}`}
        accessibilityHint="Opens a date picker"
        style={({ pressed }) => [
          styles.field,
          iosPickerOpen && styles.focused,
          error ? styles.invalid : null,
          pressed && styles.pressed,
        ]}
      >
        <Icon name="calendar-outline" size="md" color={theme.colors.textSecondary} />
        <Text variant="body" style={styles.value}>
          {displayValue}
        </Text>
      </Pressable>
      {iosPickerOpen ? (
        <DateTimePicker
          value={value}
          mode="date"
          display="inline"
          accentColor={theme.colors.primary}
          themeVariant={theme.scheme}
          onValueChange={(_event, date) => {
            onChange(date);
            setIosPickerOpen(false);
          }}
        />
      ) : null}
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
    focused: {
      borderColor: theme.colors.primary,
    },
    invalid: {
      borderColor: theme.colors.danger,
    },
    pressed: {
      opacity: 0.85,
    },
    value: {
      flex: 1,
    },
  });
