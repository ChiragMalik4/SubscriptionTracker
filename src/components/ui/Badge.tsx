import { StyleSheet, View } from 'react-native';

import { type Theme, useThemedStyles } from '@/theme';

import { Icon, type IconName } from './Icon';
import { Text } from './Text';

type BadgeProps = {
  label: string;
  tone?: 'accent' | 'success';
  icon?: IconName;
};

/** Small pill for status/trend values, e.g. "↓ 12%". */
export function Badge({ label, tone = 'accent', icon }: BadgeProps) {
  const styles = useThemedStyles(createStyles);
  const colors = tone === 'success' ? styles.success : styles.accent;
  const color = colors.color;
  return (
    <View style={[styles.badge, { backgroundColor: colors.backgroundColor }]}>
      {icon ? <Icon name={icon} size="sm" color={color} /> : null}
      <Text variant="caption" tabular style={{ color }}>
        {label}
      </Text>
    </View>
  );
}

const createStyles = (theme: Theme) => ({
  ...StyleSheet.create({
    badge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
      paddingHorizontal: theme.spacing.sm,
      paddingVertical: 2,
      borderRadius: theme.radius.pill,
      alignSelf: 'flex-start',
    },
  }),
  accent: { color: theme.colors.primary, backgroundColor: theme.colors.primaryLight },
  success: { color: theme.colors.success, backgroundColor: theme.colors.successLight },
});
