/** Subscription constants and rules; the matching types live in subscription.types.ts. */

import { type Subscription } from './subscription.types';

export const SUBSCRIPTION_STATUSES = ['active', 'cancelled'] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export const SUBSCRIPTION_CATEGORIES = [
  'entertainment',
  'music',
  'productivity',
  'cloud',
  'education',
  'health',
  'news',
  'utilities',
  'other',
] as const;
export type SubscriptionCategory = (typeof SUBSCRIPTION_CATEGORIES)[number];

export const CATEGORY_LABELS: Record<SubscriptionCategory, string> = {
  entertainment: 'Entertainment',
  music: 'Music',
  productivity: 'Productivity',
  cloud: 'Cloud & Storage',
  education: 'Education',
  health: 'Health & Fitness',
  news: 'News & Reading',
  utilities: 'Utilities',
  other: 'Other',
};

export const SUBSCRIPTION_NAME_MAX_LENGTH = 80;
export const SUBSCRIPTION_NOTES_MAX_LENGTH = 500;

/**
 * Only a cancelled subscription can be removed from the list while its payment history is kept
 * (an active one is cancelled first). Deleting permanently is allowed in either status.
 */
export const canRemoveFromList = (subscription: Pick<Subscription, 'status'>): boolean =>
  subscription.status === 'cancelled';
