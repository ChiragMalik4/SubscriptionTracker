import { type MinorUnits } from '@/domain/money/money';

export type SubscriptionPreview = {
  id: string;
  name: string;
  amount: MinorUnits;
  period: 'month' | 'year';
  nextRenewal: string;
  status: 'active' | 'cancelled';
};

/**
 * Phase 1 design-preview data only, so the placeholder list matches the visual reference.
 * Replaced by the subscriptions store in Phase 3.
 */
export const subscriptionsSample: readonly SubscriptionPreview[] = [
  {
    id: 'netflix',
    name: 'Netflix',
    amount: 64900,
    period: 'month',
    nextRenewal: 'Apr 7, 2026',
    status: 'active',
  },
  {
    id: 'spotify',
    name: 'Spotify',
    amount: 11900,
    period: 'month',
    nextRenewal: 'Apr 9, 2026',
    status: 'active',
  },
  {
    id: 'youtube',
    name: 'YouTube Premium',
    amount: 129900,
    period: 'month',
    nextRenewal: 'Apr 12, 2026',
    status: 'active',
  },
  {
    id: 'adobe',
    name: 'Adobe Creative Cloud',
    amount: 167500,
    period: 'month',
    nextRenewal: 'Apr 18, 2026',
    status: 'active',
  },
  {
    id: 'google-one',
    name: 'Google One',
    amount: 13000,
    period: 'month',
    nextRenewal: 'Apr 20, 2026',
    status: 'active',
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare',
    amount: 19900,
    period: 'month',
    nextRenewal: 'Apr 25, 2026',
    status: 'active',
  },
];
