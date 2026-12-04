import { type ViewStyle } from 'react-native';

import { type ColorScheme, type ColorTokens, darkColors, lightColors } from './colors';
import { createElevation, type ElevationToken, radius } from './shape';
import { spacing } from './spacing';
import { createTypography, type Typography } from './typography';

export type Theme = {
  scheme: ColorScheme;
  colors: ColorTokens;
  spacing: typeof spacing;
  radius: typeof radius;
  elevation: Record<ElevationToken, ViewStyle>;
  typography: Typography;
};

/** User-selectable appearance. `system` follows the device setting. */
export type ThemePreference = 'system' | 'light' | 'dark';

export function resolveColorScheme(
  preference: ThemePreference,
  systemScheme: string | null | undefined,
): ColorScheme {
  if (preference !== 'system') return preference;
  return systemScheme === 'dark' ? 'dark' : 'light';
}

export function createTheme(scheme: ColorScheme, options: { useInter: boolean }): Theme {
  const colors = scheme === 'dark' ? darkColors : lightColors;
  return {
    scheme,
    colors,
    spacing,
    radius,
    elevation: createElevation(colors.shadow),
    typography: createTypography(options.useInter),
  };
}
