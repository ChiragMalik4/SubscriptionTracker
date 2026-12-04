import { type ViewStyle } from 'react-native';

/** Corner radii per component (DESIGN_SPEC.md §5). */
export const radius = {
  button: 12,
  input: 12,
  card: 16,
  panel: 20,
  chip: 20,
  pill: 999,
} as const;

export type RadiusToken = keyof typeof radius;

export type ElevationToken = 'none' | 'sm' | 'md';

/**
 * Restrained elevation (0–8 px blur, DESIGN_SPEC.md §5). Uses the cross-platform `boxShadow`
 * style so Android and iOS render the same treatment. Borders do most of the separation work.
 */
export function createElevation(shadowColor: string): Record<ElevationToken, ViewStyle> {
  const tint = (alpha: number) =>
    `${shadowColor}${Math.round(alpha * 255)
      .toString(16)
      .padStart(2, '0')}`;
  return {
    none: {},
    sm: { boxShadow: `0px 1px 3px 0px ${tint(0.06)}` },
    md: { boxShadow: `0px 4px 8px 0px ${tint(0.08)}` },
  };
}
