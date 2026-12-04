/** Runtime constants for subscriptions; the matching types live in subscription.types.ts. */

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
