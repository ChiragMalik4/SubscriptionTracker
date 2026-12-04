import { DarkTheme, DefaultTheme, type Theme as NavigationTheme } from 'expo-router';

import { type Theme } from '@/theme';

/**
 * React Navigation theme derived from the app theme. Navigators take default surface colours from
 * it (header card, screen content, and on iOS the native stack container); without it Expo Router
 * uses the light `DefaultTheme`. On Android the stack container ignores it — see NavigationBackdrop.
 */
export function toNavigationTheme(theme: Theme): NavigationTheme {
  const isDark = theme.scheme === 'dark';
  const { colors } = theme;
  return {
    ...(isDark ? DarkTheme : DefaultTheme),
    dark: isDark,
    colors: {
      primary: colors.primary,
      background: colors.background,
      // Headers sit on the screen background (see the root Stack's headerStyle).
      card: colors.background,
      text: colors.textPrimary,
      border: colors.border,
      notification: colors.danger,
    },
  };
}
