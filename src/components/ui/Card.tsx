import { type ReactNode } from 'react';
import { type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';

import { type ElevationToken, type Theme, useTheme, useThemedStyles } from '@/theme';

type CardProps = {
  children: ReactNode;
  /** `none` removes internal padding, for edge-to-edge lists. */
  padding?: 'default' | 'none';
  elevation?: ElevationToken;
  style?: StyleProp<ViewStyle>;
};

/** Surface container: 16 px radius, 16 px padding, subtle border (DESIGN_SPEC.md §6). */
export function Card({ children, padding = 'default', elevation = 'none', style }: CardProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <View
      style={[
        styles.card,
        padding === 'default' && styles.padded,
        theme.elevation[elevation],
        style,
      ]}
    >
      {children}
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    card: {
      backgroundColor: theme.colors.surface,
      borderRadius: theme.radius.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.border,
      overflow: 'hidden',
    },
    padded: {
      padding: theme.spacing.lg,
    },
  });
