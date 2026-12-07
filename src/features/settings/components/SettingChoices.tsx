import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Chip, type Choice } from '@/components/ui';
import { type Theme, useThemedStyles } from '@/theme';

type SettingChoicesProps<T extends string> = {
  /** Accessible name of the choice group. */
  label: string;
  options: readonly Choice<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Supporting content under the chips (notes, warnings, actions). */
  children?: ReactNode;
};

/** Inline single-select chips under a settings row. */
export function SettingChoices<T extends string>({
  label,
  options,
  value,
  onChange,
  children,
}: SettingChoicesProps<T>) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.container}>
      <View style={styles.options} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {options.map((option) => (
          <Chip
            key={option.value}
            label={option.label}
            selected={option.value === value}
            onPress={() => {
              if (option.value !== value) onChange(option.value);
            }}
          />
        ))}
      </View>
      {children}
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      gap: theme.spacing.md,
      paddingHorizontal: theme.spacing.lg,
      paddingBottom: theme.spacing.lg,
    },
    options: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: theme.spacing.sm,
    },
  });
