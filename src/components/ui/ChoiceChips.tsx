import { StyleSheet, View } from 'react-native';

import { type Theme, useThemedStyles } from '@/theme';

import { Chip } from './Chip';
import { Text } from './Text';

export type Choice<T extends string> = { value: T; label: string };

type ChoiceChipsProps<T extends string> = {
  label: string;
  options: readonly Choice<T>[];
  /** `null` = nothing chosen yet (for questions that must be answered explicitly). */
  value: T | null;
  onChange: (value: T) => void;
  error?: string | undefined;
};

/** Single-select field rendered as wrapping chips (billing cycle, category, status). */
export function ChoiceChips<T extends string>({
  label,
  options,
  value,
  onChange,
  error,
}: ChoiceChipsProps<T>) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.container}>
      <Text variant="caption" tone="secondary">
        {label}
      </Text>
      <View style={styles.options} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {options.map((option) => (
          <Chip
            key={option.value}
            label={option.label}
            selected={option.value === value}
            onPress={() => onChange(option.value)}
          />
        ))}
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
      gap: theme.spacing.sm,
    },
    options: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: theme.spacing.sm,
    },
  });
