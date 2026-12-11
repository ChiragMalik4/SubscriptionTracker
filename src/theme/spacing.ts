/** Spacing scale (DESIGN_SPEC.md §4). */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  '2xl': 32,
  '3xl': 40,
} as const;

export type SpacingToken = keyof typeof spacing;

/**
 * Screen layout limits. Content is centred and capped at `maxContentWidth` so tablets, foldables
 * and landscape windows don't stretch cards and forms edge to edge; phones (narrower) are unchanged.
 */
export const layout = {
  maxContentWidth: 720,
} as const;
