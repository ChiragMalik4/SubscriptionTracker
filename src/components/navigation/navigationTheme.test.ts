import { DarkTheme, DefaultTheme } from 'expo-router';

import { createTheme } from '@/theme/theme';

import { toNavigationTheme } from './navigationTheme';

describe('toNavigationTheme', () => {
  it.each(['light', 'dark'] as const)(
    'uses the %s app palette for every navigation surface',
    (scheme) => {
      const theme = createTheme(scheme, { useInter: false });
      const nav = toNavigationTheme(theme);

      expect(nav.dark).toBe(scheme === 'dark');
      expect(nav.colors).toEqual({
        primary: theme.colors.primary,
        background: theme.colors.background,
        card: theme.colors.background,
        text: theme.colors.textPrimary,
        border: theme.colors.border,
        notification: theme.colors.danger,
      });
    },
  );

  it('never falls back to the light navigation background in dark mode', () => {
    const nav = toNavigationTheme(createTheme('dark', { useInter: false }));
    expect(nav.colors.background).toBe('#0B0B0F');
    expect(nav.colors.background).not.toBe(DefaultTheme.colors.background);
    expect(nav.colors.card).not.toBe(DefaultTheme.colors.card);
  });

  it('keeps the base theme fonts', () => {
    expect(toNavigationTheme(createTheme('dark', { useInter: false })).fonts).toBe(DarkTheme.fonts);
    expect(toNavigationTheme(createTheme('light', { useInter: false })).fonts).toBe(
      DefaultTheme.fonts,
    );
  });
});
