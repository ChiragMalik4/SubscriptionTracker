import * as Notifications from 'expo-notifications';

import { parseReminderData } from './reminderRequests';
import { expoReminderScheduler } from './reminderScheduler';
import { createReminderSync } from './syncReminders';

/** The app's reminder sync: one instance, so every reconcile (hook or clear) is serialised. */
export const reminderSync = createReminderSync(expoReminderScheduler);

/**
 * Removes every SubTrack payment reminder: cancels the scheduled ones (through the shared sync)
 * and dismisses delivered ones still in the notification tray. Notifications that aren't ours are
 * never touched. Rejects if any of ours couldn't be removed.
 */
export async function clearReminderNotifications(): Promise<void> {
  await reminderSync.sync([]);
  const presented = await Notifications.getPresentedNotificationsAsync();
  await Promise.all(
    presented
      .filter((notification) => parseReminderData(notification.request.content.data) !== null)
      .map((notification) =>
        Notifications.dismissNotificationAsync(notification.request.identifier),
      ),
  );
}
