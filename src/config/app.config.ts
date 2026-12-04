import { type CurrencyCode } from '@/domain/money/money';

/**
 * App-wide defaults. Values here become user-configurable in Settings (Phase 7);
 * until then they are the single source of truth for currency and locale.
 */
export const APP_CONFIG = {
  currency: 'INR',
  locale: 'en-IN',
} as const satisfies { currency: CurrencyCode; locale: string };
