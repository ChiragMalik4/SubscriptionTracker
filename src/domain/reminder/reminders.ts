import { addDays, compareIsoDates, type IsoDate } from '@/domain/date/isoDate';
import { type Payment } from '@/domain/payment/payment.types';
import { nextDueDate } from '@/domain/payment/paymentSchedule';
import { type Subscription } from '@/domain/subscription/subscription.types';

/** When to remind before a payment: `daysBefore` the due date at `minutesOfDay` local time. */
export type ReminderTiming = { daysBefore: number; minutesOfDay: number };

/** A local wall-clock moment: a calendar date and minutes since midnight. */
export type ReminderMoment = { date: IsoDate; minutesOfDay: number };

export type PlannedReminder = {
  subscriptionId: string;
  subscriptionName: string;
  /** The occurrence being reminded about (`nextDueDate`). */
  dueDate: IsoDate;
  fireOn: IsoDate;
  minutesOfDay: number;
};

/** iOS keeps at most 64 pending notifications per app; stay well below on every platform. */
export const MAX_SCHEDULED_REMINDERS = 50;

function isAfter(a: ReminderMoment, b: ReminderMoment): boolean {
  const byDate = compareIsoDates(a.date, b.date);
  return byDate === 0 ? a.minutesOfDay > b.minutesOfDay : byDate > 0;
}

/**
 * The reminder for a subscription's next unpaid occurrence, or null when there is nothing to
 * remind: cancelled (no next due date), overdue, or the reminder time is not after `now`.
 */
export function reminderFor(
  subscription: Subscription,
  payments: readonly Payment[],
  timing: ReminderTiming,
  now: ReminderMoment,
): PlannedReminder | null {
  const dueDate = nextDueDate(subscription, payments);
  if (dueDate === null || compareIsoDates(dueDate, now.date) < 0) return null;
  const fireOn = addDays(dueDate, -timing.daysBefore);
  if (!isAfter({ date: fireOn, minutesOfDay: timing.minutesOfDay }, now)) return null;
  return {
    subscriptionId: subscription.id,
    subscriptionName: subscription.name,
    dueDate,
    fireOn,
    minutesOfDay: timing.minutesOfDay,
  };
}

/** One reminder per remindable subscription, soonest first, capped at `limit`. */
export function planReminders(
  subscriptions: readonly Subscription[],
  payments: readonly Payment[],
  timing: ReminderTiming,
  now: ReminderMoment,
  limit: number = MAX_SCHEDULED_REMINDERS,
): PlannedReminder[] {
  return subscriptions
    .flatMap((s) => reminderFor(s, payments, timing, now) ?? [])
    .sort(
      (a, b) =>
        compareIsoDates(a.fireOn, b.fireOn) ||
        a.minutesOfDay - b.minutesOfDay ||
        a.subscriptionName.localeCompare(b.subscriptionName, undefined, { sensitivity: 'base' }) ||
        (a.subscriptionId < b.subscriptionId ? -1 : 1),
    )
    .slice(0, limit);
}
