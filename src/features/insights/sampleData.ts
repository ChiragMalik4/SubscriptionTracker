import { type MinorUnits } from '@/domain/money/money';

/**
 * Phase 1 design-preview data only, so the placeholder insights match the visual reference.
 * Replaced by computed insights (and richer charts) in Phase 4.
 */
export const insightsSample = {
  totalSpend: 249700 satisfies MinorUnits,
  changePercent: 12,
  monthly: [
    { label: 'Oct', value: 2650 },
    { label: 'Nov', value: 2900 },
    { label: 'Dec', value: 2700 },
    { label: 'Jan', value: 2550 },
    { label: 'Feb', value: 2842 },
    { label: 'Mar', value: 2497 },
  ],
  categories: [
    { name: 'Entertainment', share: 0.52 },
    { name: 'Productivity', share: 0.27 },
    { name: 'Cloud & Storage', share: 0.08 },
    { name: 'Other', share: 0.13 },
  ],
} as const;
