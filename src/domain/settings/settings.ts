import { type CurrencyCode } from '@/domain/money/money';
import { type ReminderTiming } from '@/domain/reminder/reminders';

export const THEME_PREFERENCES = ['system', 'light', 'dark'] as const;
export type ThemeSetting = (typeof THEME_PREFERENCES)[number];

/** Reminder lead times offered in Settings: on the due date, or 1, 3 or 7 days before. */
export const REMINDER_LEAD_DAYS = [0, 1, 3, 7] as const;
export type ReminderLeadDays = (typeof REMINDER_LEAD_DAYS)[number];

/** User preferences, persisted on the device. */
export type AppSettings = {
  /** Display currency only: changing it never converts stored amounts. */
  currency: CurrencyCode;
  theme: ThemeSetting;
  /** Days before each payment to remind; `null` turns payment reminders off. */
  reminderDaysBefore: ReminderLeadDays | null;
};

export function isThemeSetting(value: unknown): value is ThemeSetting {
  return (THEME_PREFERENCES as readonly unknown[]).includes(value);
}

export function isReminderLeadDays(value: unknown): value is ReminderLeadDays {
  return (REMINDER_LEAD_DAYS as readonly unknown[]).includes(value);
}

/** The reminder timing for a lead time at a fixed time of day, or null when reminders are off. */
export function reminderTiming(
  daysBefore: ReminderLeadDays | null,
  minutesOfDay: number,
): ReminderTiming | null {
  return daysBefore === null ? null : { daysBefore, minutesOfDay };
}
