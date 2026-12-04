import { createContext, type ReactNode, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';

import { createTheme, resolveColorScheme, type Theme, type ThemePreference } from './theme';

type ThemeContextValue = {
  theme: Theme;
  preference: ThemePreference;
  setPreference: (preference: ThemePreference) => void;
};

export const ThemeContext = createContext<ThemeContextValue | null>(null);

type ThemeProviderProps = {
  children: ReactNode;
  /** Whether Inter loaded; otherwise typography uses the system font. */
  fontsLoaded: boolean;
};

/**
 * Single source of truth for the active theme. The preference lives in memory for now;
 * it is persisted with the rest of Settings in Phase 7.
 */
export function ThemeProvider({ children, fontsLoaded }: ThemeProviderProps) {
  const systemScheme = useColorScheme();
  const [preference, setPreference] = useState<ThemePreference>('system');
  const scheme = resolveColorScheme(preference, systemScheme);

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme: createTheme(scheme, { useInter: fontsLoaded }),
      preference,
      setPreference,
    }),
    [scheme, fontsLoaded, preference],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
