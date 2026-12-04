import { type TextStyle } from 'react-native';

/**
 * Type scale (DESIGN_SPEC.md §3). Inter is loaded at startup; if it fails to load the scale
 * falls back to the native system font with equivalent weights.
 */

export type TextVariant = 'display' | 'h1' | 'h2' | 'h3' | 'body' | 'bodySmall' | 'caption';

type FontWeight = 400 | 500 | 600 | 700;

/** Inter family names as registered by `useFonts` (one family per weight, see fonts.ts). */
export const interFamilies: Record<FontWeight, string> = {
  400: 'Inter_400Regular',
  500: 'Inter_500Medium',
  600: 'Inter_600SemiBold',
  700: 'Inter_700Bold',
};

const LINE_HEIGHT = { heading: 1.2, body: 1.45, caption: 1.35 } as const;

const scale: Record<
  TextVariant,
  { size: number; weight: FontWeight; leading: keyof typeof LINE_HEIGHT }
> = {
  display: { size: 32, weight: 700, leading: 'heading' },
  h1: { size: 26, weight: 700, leading: 'heading' },
  h2: { size: 20, weight: 600, leading: 'heading' },
  h3: { size: 16, weight: 600, leading: 'heading' },
  body: { size: 15, weight: 400, leading: 'body' },
  bodySmall: { size: 14, weight: 400, leading: 'body' },
  caption: { size: 12, weight: 500, leading: 'caption' },
};

export type Typography = Record<TextVariant, TextStyle>;

export function createTypography(useInter: boolean): Typography {
  const entries = Object.entries(scale).map(([variant, { size, weight, leading }]) => {
    const font: TextStyle = useInter
      ? { fontFamily: interFamilies[weight] }
      : { fontWeight: String(weight) as TextStyle['fontWeight'] };
    const style: TextStyle = {
      ...font,
      fontSize: size,
      lineHeight: Math.round(size * LINE_HEIGHT[leading]),
    };
    return [variant, style] as const;
  });
  return Object.fromEntries(entries) as Typography;
}
