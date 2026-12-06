import { type CurrencyCode } from '@/domain/money/money';
import { type ReminderTiming } from '@/domain/reminder/reminders';

/**
 * App-wide defaults. Values here become user-configurable in Settings (Phase 7);
 * until then they are the single source of truth for currency and locale.
 */
export const APP_CONFIG = {
  currency: 'INR',
  locale: 'en-IN',
  /** Payment reminders: 1 day before each due date, at 9:00 local time. */
  reminders: { daysBefore: 1, minutesOfDay: 9 * 60 },
} as const satisfies { currency: CurrencyCode; locale: string; reminders: ReminderTiming };
