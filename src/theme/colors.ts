/**
 * Colour palettes. Hex values come from docs/design/DESIGN_SPEC.md §2 unless marked otherwise.
 * Feature code never imports these directly — read them from `useTheme().colors`.
 */

export type ColorScheme = 'light' | 'dark';

export type ColorTokens = {
  primary: string;
  primaryLight: string;
  background: string;
  surface: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  // Supporting tokens not defined by the spec (needed for content on primary, status, shadows).
  onPrimary: string;
  success: string;
  successLight: string;
  danger: string;
  shadow: string;
};

export const lightColors: ColorTokens = {
  primary: '#8B5CF6',
  primaryLight: '#EDE9FE',
  background: '#FFFFFF',
  surface: '#F6F7FB',
  border: '#E5E7EB',
  textPrimary: '#0F172A',
  textSecondary: '#64748B',
  onPrimary: '#FFFFFF',
  success: '#16A34A',
  successLight: '#DCFCE7',
  danger: '#DC2626',
  shadow: '#0F172A',
};

export const darkColors: ColorTokens = {
  primary: '#A78BFA',
  primaryLight: '#312E81',
  background: '#0B0B0F',
  surface: '#111827',
  border: '#1F2937',
  textPrimary: '#F8FAFC',
  textSecondary: '#94A3B8',
  onPrimary: '#FFFFFF',
  success: '#4ADE80',
  successLight: '#14532D',
  danger: '#F87171',
  shadow: '#000000',
};
