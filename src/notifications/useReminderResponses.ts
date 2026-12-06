import * as Notifications from 'expo-notifications';
import { useEffect, useRef } from 'react';

import { parseReminderData } from './reminderRequests';

/**
 * Calls `openSubscription` when the user taps one of our reminders: once for the tap that launched
 * the app (cold start), and for every tap while it runs. Other notifications are ignored.
 */
export function useReminderResponses(openSubscription: (subscriptionId: string) => void): void {
  const open = useRef(openSubscription);
  useEffect(() => {
    open.current = openSubscription;
  });

  useEffect(() => {
    // The listener may also deliver the launching response; handle each response once.
    let handled: string | null = null;
    const handle = (response: Notifications.NotificationResponse) => {
      const { notification } = response;
      const key = `${notification.request.identifier}@${notification.date}`;
      if (key === handled) return;
      handled = key;
      const data = parseReminderData(notification.request.content.data);
      // Cleared either way, so the same response never re-opens a screen.
      Notifications.clearLastNotificationResponse();
      if (data) open.current(data.subscriptionId);
    };

    const launch = Notifications.getLastNotificationResponse();
    if (launch) handle(launch);
    const subscription = Notifications.addNotificationResponseReceivedListener(handle);
    return () => subscription.remove();
  }, []);
}
