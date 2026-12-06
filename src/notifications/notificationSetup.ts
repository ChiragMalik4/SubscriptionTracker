import * as Notifications from 'expo-notifications';
// Named import: the enum is re-exported in a way eslint-plugin-import's namespace check can't follow.
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

/** Android channel for payment reminders. Its importance can't change after creation. */
export const REMINDER_CHANNEL_ID = 'payment-reminders';

/** Show reminders that arrive while the app is open: banner and list, sound, no badge. */
export function configureNotificationHandler(): void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

/**
 * Creates (or updates the name of) the reminder channel. On Android 13+ the permission prompt only
 * appears once a channel exists, so this runs before any permission request.
 */
export async function setUpReminderChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(REMINDER_CHANNEL_ID, {
    name: 'Payment reminders',
    description: 'Reminders before subscription payments are due',
    importance: AndroidImportance.DEFAULT,
  });
}
