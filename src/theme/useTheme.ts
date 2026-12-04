import { useContext, useMemo } from 'react';

import { type Theme } from './theme';
import { ThemeContext } from './ThemeProvider';

function useThemeContext() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used inside <ThemeProvider>.');
  }
  return context;
}

/** The active theme tokens. */
export function useTheme(): Theme {
  return useThemeContext().theme;
}

/** Appearance preference and its setter (for the Settings screen). */
export function useThemePreference() {
  const { preference, setPreference } = useThemeContext();
  return { preference, setPreference };
}

/**
 * Builds a style object from the theme, memoised per theme.
 * Define `createStyles` at module scope: `const createStyles = (t: Theme) => StyleSheet.create({...})`.
 */
export function useThemedStyles<T>(createStyles: (theme: Theme) => T): T {
  const theme = useTheme();
  return useMemo(() => createStyles(theme), [createStyles, theme]);
}
