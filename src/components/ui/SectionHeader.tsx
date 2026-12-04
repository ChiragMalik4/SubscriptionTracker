import { Pressable, StyleSheet, View } from 'react-native';

import { type Theme, useThemedStyles } from '@/theme';

import { Text } from './Text';

type SectionHeaderProps = {
  title: string;
  actionLabel?: string;
  onActionPress?: () => void;
};

export function SectionHeader({ title, actionLabel, onActionPress }: SectionHeaderProps) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.row}>
      <Text variant="h3" accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      {actionLabel ? (
        <Pressable
          onPress={onActionPress}
          disabled={!onActionPress}
          accessibilityRole="button"
          hitSlop={8}
        >
          <Text variant="bodySmall" tone="accent">
            {actionLabel}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: theme.spacing.md,
    },
    title: {
      flex: 1,
    },
  });
