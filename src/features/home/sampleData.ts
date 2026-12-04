import { type MinorUnits } from '@/domain/money/money';

/**
 * Phase 1 design-preview data only, so the placeholder dashboard matches the visual reference.
 * Replaced by store-derived values in Phase 4.
 */
export const homeSample = {
  monthlySpend: 249700 satisfies MinorUnits,
  previousMonthSpend: 284200 satisfies MinorUnits,
  changePercent: 12,
  activeCount: 6,
  trend: [
    { label: 'Oct', value: 2650 },
    { label: 'Nov', value: 2900 },
    { label: 'Dec', value: 2700 },
    { label: 'Jan', value: 2550 },
    { label: 'Feb', value: 2842 },
    { label: 'Mar', value: 2497 },
  ],
  upcoming: [
    { id: 'netflix', name: 'Netflix', daysUntil: 3, amount: 64900 satisfies MinorUnits },
    { id: 'spotify', name: 'Spotify', daysUntil: 5, amount: 11900 satisfies MinorUnits },
    { id: 'youtube', name: 'YouTube Premium', daysUntil: 8, amount: 129900 satisfies MinorUnits },
  ],
} as const;
