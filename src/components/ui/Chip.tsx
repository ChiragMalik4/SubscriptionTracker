import { Pressable, StyleSheet, View } from 'react-native';

import { type Theme, useThemedStyles } from '@/theme';

import { Text } from './Text';

type ChipProps = {
  label: string;
  selected?: boolean;
  /** Optional count badge, e.g. "Active 6". */
  count?: number;
  onPress?: () => void;
};

/** Pill-shaped filter chip: primary-light when selected, neutral surface otherwise. */
export function Chip({ label, selected = false, count, onPress }: ChipProps) {
  const styles = useThemedStyles(createStyles);
  const tone = selected ? 'accent' : 'primary';

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={count === undefined ? label : `${label}, ${count}`}
      style={({ pressed }) => [
        styles.chip,
        selected ? styles.selected : styles.unselected,
        pressed && styles.pressed,
      ]}
    >
      <Text variant="bodySmall" tone={tone} style={selected && styles.selectedLabel}>
        {label}
      </Text>
      {count === undefined ? null : (
        <View style={[styles.count, selected && styles.countSelected]}>
          <Text variant="caption" tone={selected ? 'accent' : 'secondary'} tabular>
            {count}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.xs,
      minHeight: 36,
      paddingHorizontal: theme.spacing.lg,
      borderRadius: theme.radius.chip,
      borderWidth: 1,
    },
    selected: {
      backgroundColor: theme.colors.primaryLight,
      borderColor: theme.colors.primary,
    },
    unselected: {
      backgroundColor: theme.colors.surface,
      borderColor: theme.colors.border,
    },
    selectedLabel: {
      fontFamily: theme.typography.h3.fontFamily,
      fontWeight: theme.typography.h3.fontWeight,
    },
    pressed: {
      opacity: 0.85,
    },
    count: {
      minWidth: 18,
      paddingHorizontal: theme.spacing.xs,
      borderRadius: theme.radius.pill,
      backgroundColor: theme.colors.background,
      alignItems: 'center',
    },
    countSelected: {
      backgroundColor: theme.colors.background,
    },
  });
