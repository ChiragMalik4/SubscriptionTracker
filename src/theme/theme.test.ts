import { darkColors, lightColors } from './colors';
import { createTheme, resolveColorScheme } from './theme';

describe('resolveColorScheme', () => {
  it('follows the device when preference is system', () => {
    expect(resolveColorScheme('system', 'dark')).toBe('dark');
    expect(resolveColorScheme('system', 'light')).toBe('light');
  });

  it('defaults to light when the device reports no scheme', () => {
    expect(resolveColorScheme('system', null)).toBe('light');
    expect(resolveColorScheme('system', undefined)).toBe('light');
  });

  it('honours an explicit preference over the device', () => {
    expect(resolveColorScheme('light', 'dark')).toBe('light');
    expect(resolveColorScheme('dark', 'light')).toBe('dark');
  });
});

describe('createTheme', () => {
  it('uses the spec palettes', () => {
    expect(createTheme('light', { useInter: true }).colors.primary).toBe('#8B5CF6');
    expect(createTheme('dark', { useInter: true }).colors.primary).toBe('#A78BFA');
    expect(Object.keys(lightColors)).toEqual(Object.keys(darkColors));
  });

  it('builds the spec type scale with ~1.2 / 1.45 / 1.35 line heights', () => {
    const { typography } = createTheme('light', { useInter: true });
    expect(typography.display).toMatchObject({ fontSize: 32, lineHeight: 38 });
    expect(typography.h1).toMatchObject({ fontSize: 26, fontFamily: 'Inter_700Bold' });
    expect(typography.h2).toMatchObject({ fontSize: 20, fontFamily: 'Inter_600SemiBold' });
    expect(typography.body).toMatchObject({ fontSize: 15, lineHeight: 22 });
    expect(typography.caption).toMatchObject({ fontSize: 12, fontFamily: 'Inter_500Medium' });
  });

  it('falls back to system font weights when Inter is unavailable', () => {
    const { typography } = createTheme('light', { useInter: false });
    expect(typography.h1.fontFamily).toBeUndefined();
    expect(typography.h1.fontWeight).toBe('700');
  });

  it('produces subtle shadows within the 0–8 px range', () => {
    const { elevation } = createTheme('light', { useInter: true });
    expect(elevation.none).toEqual({});
    expect(elevation.md.boxShadow).toMatch(/^0px 4px 8px 0px #0F172A[0-9a-f]{2}$/);
  });
});
