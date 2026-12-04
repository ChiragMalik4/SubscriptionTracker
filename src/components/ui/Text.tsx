import { Text as RNText, type TextProps as RNTextProps } from 'react-native';

import { type ColorTokens, type TextVariant, useTheme } from '@/theme';

export type TextTone = 'primary' | 'secondary' | 'accent' | 'onPrimary' | 'success' | 'danger';

const toneToColor: Record<TextTone, keyof ColorTokens> = {
  primary: 'textPrimary',
  secondary: 'textSecondary',
  accent: 'primary',
  onPrimary: 'onPrimary',
  success: 'success',
  danger: 'danger',
};

export type TextProps = RNTextProps & {
  variant?: TextVariant;
  tone?: TextTone;
  /** Tabular figures for financial amounts so digits align. */
  tabular?: boolean;
};

export function Text({
  variant = 'body',
  tone = 'primary',
  tabular = false,
  style,
  ...rest
}: TextProps) {
  const theme = useTheme();
  return (
    <RNText
      style={[
        theme.typography[variant],
        { color: theme.colors[toneToColor[tone]] },
        tabular && { fontVariant: ['tabular-nums'] },
        style,
      ]}
      {...rest}
    />
  );
}
