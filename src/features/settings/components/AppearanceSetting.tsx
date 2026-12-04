import { StyleSheet, View } from 'react-native';

import { Avatar, Chip, ListItem } from '@/components/ui';
import { type Theme, type ThemePreference, useThemedStyles, useThemePreference } from '@/theme';

const OPTIONS: readonly { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

/** Appearance row with an inline System / Light / Dark selector. */
export function AppearanceSetting() {
  const styles = useThemedStyles(createStyles);
  const { preference, setPreference } = useThemePreference();

  return (
    <View>
      <ListItem
        leading={<Avatar icon="moon-outline" />}
        title="Appearance"
        subtitle="Light / Dark / System"
      />
      <View style={styles.options} accessibilityRole="radiogroup">
        {OPTIONS.map((option) => (
          <Chip
            key={option.value}
            label={option.label}
            selected={preference === option.value}
            onPress={() => setPreference(option.value)}
          />
        ))}
      </View>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    options: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: theme.spacing.sm,
      paddingHorizontal: theme.spacing.lg,
      paddingBottom: theme.spacing.lg,
    },
  });
