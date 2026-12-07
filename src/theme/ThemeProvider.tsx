import { createContext, type ReactNode, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';

import { createTheme, resolveColorScheme, type Theme, type ThemePreference } from './theme';

type ThemeContextValue = {
  theme: Theme;
  preference: ThemePreference;
  setPreference: (preference: ThemePreference) => void;
};

const noop = () => undefined;

export const ThemeContext = createContext<ThemeContextValue | null>(null);

type ThemeProviderProps = {
  children: ReactNode;
  /** Whether Inter loaded; otherwise typography uses the system font. */
  fontsLoaded: boolean;
  /** Controlled preference (the app passes the saved setting). Omitted: kept in local state. */
  preference?: ThemePreference;
  /** Called by `setPreference` when the preference is controlled. */
  onPreferenceChange?: (preference: ThemePreference) => void;
};

/**
 * Single source of truth for the active theme. The app controls the preference from its saved
 * settings; without `preference` (e.g. in tests) it is held in local state.
 */
export function ThemeProvider({
  children,
  fontsLoaded,
  preference: controlled,
  onPreferenceChange,
}: ThemeProviderProps) {
  const systemScheme = useColorScheme();
  const [local, setLocal] = useState<ThemePreference>('system');
  const preference = controlled ?? local;
  const setPreference = controlled === undefined ? setLocal : (onPreferenceChange ?? noop);
  const scheme = resolveColorScheme(preference, systemScheme);

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme: createTheme(scheme, { useInter: fontsLoaded }),
      preference,
      setPreference,
    }),
    [scheme, fontsLoaded, preference, setPreference],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
