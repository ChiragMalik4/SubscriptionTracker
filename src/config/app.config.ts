import { type AppSettings } from '@/domain/settings/settings';

/**
 * App-wide constants. User preferences (currency, theme, reminder lead time) live in the settings
 * store; `DEFAULT_SETTINGS` is what a fresh install starts with.
 */
export const APP_CONFIG = {
  /** Dates and numbers outside money are always formatted in this locale. */
  locale: 'en-IN',
  /** Payment reminders fire at this local time (minutes since midnight: 9:00). */
  reminderMinutesOfDay: 9 * 60,
} as const satisfies { locale: string; reminderMinutesOfDay: number };

export const DEFAULT_SETTINGS: Readonly<AppSettings> = {
  currency: 'INR',
  theme: 'system',
  reminderDaysBefore: 1,
};
