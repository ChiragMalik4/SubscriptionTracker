import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme';

/**
 * Opaque, theme-coloured layer behind the root navigator.
 *
 * On Android the native stack's container is transparent (react-native-screens applies
 * `nativeContainerBackgroundColor` on iOS only), and during push/pop transitions a screen's
 * content can be momentarily absent. Without this layer the Android window background shows
 * through — white, which flashes in dark mode.
 */
export function NavigationBackdrop({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return (
    <View
      testID="navigation-backdrop"
      style={[styles.fill, { backgroundColor: theme.colors.background }]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
});
