import * as Notifications from 'expo-notifications';

import { toLocalDate } from '@/domain/date/isoDate';

import { REMINDER_CHANNEL_ID } from './notificationSetup';
import { parseReminderData, reminderData, type ReminderRequest } from './reminderRequests';

/** A reminder the OS has scheduled, identified by the native id `scheduleNotificationAsync` returned. */
export type ScheduledReminder = { id: string; subscriptionId: string; signature: string };

/** The OS notification schedule, limited to our reminders. Swappable in tests. */
export interface ReminderScheduler {
  list(): Promise<ScheduledReminder[]>;
  /** Resolves with the native identifier. */
  schedule(request: ReminderRequest): Promise<string>;
  cancel(id: string): Promise<void>;
}

/** Local wall-clock time on `fireOn` (DST and time zone follow the device at scheduling time). */
export function reminderFireDate(request: Pick<ReminderRequest, 'fireOn' | 'minutesOfDay'>): Date {
  const date = toLocalDate(request.fireOn);
  date.setHours(Math.floor(request.minutesOfDay / 60), request.minutesOfDay % 60, 0, 0);
  return date;
}

export const expoReminderScheduler: ReminderScheduler = {
  async list() {
    const requests = await Notifications.getAllScheduledNotificationsAsync();
    return requests.flatMap((request) => {
      const data = parseReminderData(request.content.data);
      return data
        ? [
            {
              id: request.identifier,
              subscriptionId: data.subscriptionId,
              signature: data.signature,
            },
          ]
        : [];
    });
  },
  schedule: (request) =>
    Notifications.scheduleNotificationAsync({
      content: { title: request.title, body: request.body, data: reminderData(request) },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: reminderFireDate(request),
        channelId: REMINDER_CHANNEL_ID,
      },
    }),
  cancel: (id) => Notifications.cancelScheduledNotificationAsync(id),
};
