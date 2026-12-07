import { z } from 'zod';

import { daysBetween, toIsoDate } from '@/domain/date/isoDate';
import { type Payment } from '@/domain/payment/payment.types';
import {
  planReminders,
  type PlannedReminder,
  type ReminderMoment,
  type ReminderTiming,
} from '@/domain/reminder/reminders';
import { type Subscription } from '@/domain/subscription/subscription.types';
import { displayDate, relativeDays } from '@/lib/format';

/** Marks our scheduled notifications in `content.data`; anything else scheduled is never touched. */
export const REMINDER_KIND = 'payment-reminder';

/** A reminder ready to schedule: when, what it says, and a signature of both. */
export type ReminderRequest = {
  subscriptionId: string;
  fireOn: PlannedReminder['fireOn'];
  minutesOfDay: number;
  title: string;
  body: string;
  /**
   * Identifies the exact notification (due date, fire time and text). A scheduled reminder whose
   * signature no longer matches the plan is stale and is replaced.
   */
  signature: string;
};

const reminderDataSchema = z.object({
  kind: z.literal(REMINDER_KIND),
  subscriptionId: z.string().min(1),
  signature: z.string().min(1),
});
export type ReminderData = z.infer<typeof reminderDataSchema>;

/** Reads our reminder data from a notification's `content.data`; null for anything else. */
export function parseReminderData(data: unknown): ReminderData | null {
  const parsed = reminderDataSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}

export function reminderData(request: ReminderRequest): ReminderData {
  return {
    kind: REMINDER_KIND,
    subscriptionId: request.subscriptionId,
    signature: request.signature,
  };
}

/** The local wall-clock moment of a JS `Date`. */
export function toReminderMoment(date: Date): ReminderMoment {
  return { date: toIsoDate(date), minutesOfDay: date.getHours() * 60 + date.getMinutes() };
}

/** Notification text never includes the amount (it may show on the lock screen). */
export function toReminderRequest(plan: PlannedReminder): ReminderRequest {
  const title = `${plan.subscriptionName} renews ${relativeDays(daysBetween(plan.fireOn, plan.dueDate))}`;
  const body = `Payment due ${displayDate(plan.dueDate)}. Tap to view or record it.`;
  return {
    subscriptionId: plan.subscriptionId,
    fireOn: plan.fireOn,
    minutesOfDay: plan.minutesOfDay,
    title,
    body,
    signature: JSON.stringify([plan.dueDate, plan.fireOn, plan.minutesOfDay, title, body]),
  };
}

/**
 * Every reminder that should be scheduled at `now` with `timing` (the user's lead time at the
 * app's reminder time); none when reminders are turned off (`null`).
 */
export function buildReminderRequests(
  subscriptions: readonly Subscription[],
  payments: readonly Payment[],
  timing: ReminderTiming | null,
  now: Date,
): ReminderRequest[] {
  if (timing === null) return [];
  return planReminders(subscriptions, payments, timing, toReminderMoment(now)).map(
    toReminderRequest,
  );
}
