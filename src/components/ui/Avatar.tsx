import { StyleSheet, View } from 'react-native';

import { type Theme, useThemedStyles } from '@/theme';

import { Icon, type IconName } from './Icon';
import { Text } from './Text';

type AvatarProps = {
  /** Shows the first letter of `name` unless `icon` is given. */
  name?: string;
  icon?: IconName;
  size?: 'md' | 'lg';
};

/** Rounded square tile used for brand/initial placeholders and row icons. */
export function Avatar({ name, icon, size = 'md' }: AvatarProps) {
  const styles = useThemedStyles(createStyles);
  const initial = name?.trim().charAt(0).toUpperCase() ?? '';
  return (
    <View style={[styles.tile, size === 'lg' && styles.large]}>
      {icon ? (
        <Icon name={icon} size="md" color={styles.glyph.color} />
      ) : (
        <Text variant="h3" tone="accent">
          {initial}
        </Text>
      )}
    </View>
  );
}

const createStyles = (theme: Theme) => ({
  ...StyleSheet.create({
    tile: {
      width: 40,
      height: 40,
      borderRadius: theme.radius.button,
      backgroundColor: theme.colors.primaryLight,
      alignItems: 'center',
      justifyContent: 'center',
    },
    large: {
      width: 48,
      height: 48,
      borderRadius: theme.radius.pill,
    },
  }),
  glyph: { color: theme.colors.primary },
});
